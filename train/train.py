"""Body sense and world model, trained once on a PC.

  python train/train.py data/a,data/b 24000 out/net [out/previous]

Reads the files written by gather.ts and writes <out>.pt and <out>.f32 (plain float32 in the order of src/ai/net.ts).
The policy learned here is thrown away by birth.ts: the cat in the game starts without it.
"""
import glob, sys, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F

DEV = 'cuda' if torch.cuda.is_available() else 'cpu'
OBS, ACT, Z, K = 128, 18, 64, 4
# Mirror image of actions and senses, so that left is learned from right.
MIRROR = np.array([0, 2, 1, 4, 3, 5, 7, 6, 8, 10, 9, 11, 12, 15, 14, 13, 17, 16])
FLIP = [0, 3, 8, 10, 15, 18, 20, 22, 59, 60, 62, 65, 67, 71, 78, 80, 84, 91, 93, 97, 99, 103, 105, 109, 111, 125]
PERM = np.arange(OBS)
for i in range(16):
    PERM[24 + i] = 24 + (8 - i + 16) % 16
    PERM[40 + i] = 40 + (8 - i + 16) % 16
SIGN = np.ones(OBS, np.float32)
SIGN[FLIP] = -1
LAYERS = ['e1', 'e2', 'e3', 'p1', 'p2', 'a1', 'a2', 'v1', 'v2']


def ln(x):
    return (x - x.mean(-1, keepdim=True)) / torch.sqrt(x.var(-1, unbiased=False, keepdim=True) + 1e-5)


class Net(nn.Module):
    def __init__(s):
        super().__init__()
        s.e1, s.e2, s.e3 = nn.Linear(OBS, 192), nn.Linear(192, 128), nn.Linear(128, Z)
        s.p1, s.p2 = nn.Linear(Z + ACT, 160), nn.Linear(160, Z)
        s.a1, s.a2 = nn.Linear(Z, 96), nn.Linear(96, ACT)
        s.v1, s.v2 = nn.Linear(Z, 80), nn.Linear(80, 6)

    def encode(s, o):
        return ln(s.e3(F.silu(ln(s.e2(F.silu(ln(s.e1(o))))))))

    def imagine(s, z, a):
        return ln(z + s.p2(F.silu(ln(s.p1(torch.cat([z, a], -1))))))

    def policy(s, z):
        return s.a2(F.silu(s.a1(z)))

    def sense(s, z):  # value, hurt, dx, dy, ground, spare
        return s.v2(F.silu(s.v1(z)))


def load(prefix):
    O, M = [], []
    for f in sorted(glob.glob(prefix + '_*.obs')):
        o = np.fromfile(f, np.float16).reshape(-1, OBS)
        m = np.fromfile(f[:-4] + '.meta', np.float32).reshape(-1, 8)
        m[-1, 7] = 0
        O.append(o)
        M.append(m)
    return np.concatenate(O), np.concatenate(M)


def export(net, path):
    out = []
    for n in LAYERS:
        l = getattr(net, n)
        out += [l.weight.detach().cpu().numpy().astype(np.float32).ravel(), l.bias.detach().cpu().numpy().astype(np.float32)]
    np.concatenate(out).tofile(path)


def train(O, M, steps, net, lr, bs=4096):
    net = net.to(DEV)
    target = Net().to(DEV)
    target.load_state_dict(net.state_dict())
    opt = torch.optim.AdamW(net.parameters(), lr=lr, weight_decay=1e-4, fused=DEV == 'cuda')
    plan = torch.optim.lr_scheduler.OneCycleLR(opt, lr, total_steps=steps, pct_start=0.08)
    N, link, whole = len(O), M[:, 7], np.ones(len(O), bool)
    for k in range(K):
        whole[: N - K] &= link[k : N - K + k] > 0
    whole[N - K - 1 :] = False
    runs = torch.from_numpy(np.nonzero(whole)[0]).to(DEV)
    lessons = torch.from_numpy(np.nonzero(M[:, 1] >= 0)[0]).to(DEV)
    print('moments', N, 'runs', len(runs), 'lessons', len(lessons), 'params', sum(p.numel() for p in net.parameters()), flush=True)
    O, M = torch.from_numpy(O).to(DEV), torch.from_numpy(M).to(DEV)
    perm, sign, mirror = (torch.from_numpy(x).to(DEV) for x in (PERM, SIGN, MIRROR))
    h, t0, heavy = bs // 2, time.time(), torch.tensor(3.0, device=DEV)

    def look(j, f):
        o = O[j].float()
        return torch.where(f[:, None], o[:, perm] * sign, o)

    def act(a, f):
        a = a.long()
        return torch.where(f & (a >= 0), mirror[a.clamp(min=0)], a)

    for it in range(steps):
        i = torch.cat([runs[torch.randint(len(runs), (h,), device=DEV)], lessons[torch.randint(len(lessons), (h,), device=DEV)]])
        f = torch.rand(len(i), device=DEV) < 0.5
        z, m = net.encode(look(i, f)), M[i]
        label, logit, v = act(m[:, 1], f), net.policy(z), net.sense(z)
        l_pol = F.cross_entropy(logit, label, ignore_index=-1, label_smoothing=0.02)
        has = (m[:, 2] >= 0).float()
        l_val = (has * (v[:, 0] - m[:, 2]) ** 2).sum() / has.sum().clamp(min=1)
        zz, fh, l_jepa, l_sense = z[:h], f[:h], 0, 0
        for k in range(K):
            # Joint-embedding prediction: imagine K steps ahead and meet the slow target encoder there.
            now, then = M[i[:h] + k], i[:h] + k + 1
            zz = net.imagine(zz, F.one_hot(act(now[:, 0], fh), ACT).float())
            with torch.no_grad():
                goal = target.encode(look(then, fh))
            l_jepa = l_jepa + F.mse_loss(zz, goal) / K
            r, nx = net.sense(zz), M[then]
            q = (nx[:, 2] >= 0).float()
            l_sense = l_sense + (
                F.binary_cross_entropy_with_logits(r[:, 1], now[:, 3], pos_weight=heavy)
                + F.mse_loss(r[:, 2], torch.where(fh, -now[:, 4], now[:, 4]))
                + F.mse_loss(r[:, 3], now[:, 5])
                + 0.3 * F.binary_cross_entropy_with_logits(r[:, 4], now[:, 6])
                + (q * (r[:, 0] - nx[:, 2]) ** 2).sum() / q.sum().clamp(min=1)
                + 0.3 * F.cross_entropy(net.policy(zz), act(nx[:, 1], fh), ignore_index=-1)
            ) / K
        spread = F.relu(0.8 - z.std(0)).mean()
        loss = l_pol + l_val + l_jepa + l_sense + spread
        opt.zero_grad()
        loss.backward()
        nn.utils.clip_grad_norm_(net.parameters(), 1.0)
        opt.step()
        plan.step()
        with torch.no_grad():
            torch._foreach_lerp_(list(target.parameters()), list(net.parameters()), 0.01)
        if it % 500 == 0 or it == steps - 1:
            hit = (logit.argmax(-1) == label)[label >= 0].float().mean().item()
            print(it, 'policy %.3f hit %.3f value %.4f jepa %.4f sense %.3f spread %.2f  %.0fs' % (l_pol.item(), hit, l_val.item(), l_jepa.item(), l_sense.item(), z.std(0).mean().item(), time.time() - t0), flush=True)
    return net


if __name__ == '__main__':
    parts = [load(p) for p in sys.argv[1].split(',')]
    net = Net()
    if len(sys.argv) > 4:
        net.load_state_dict(torch.load(sys.argv[4] + '.pt', map_location='cpu'))
    net = train(np.concatenate([p[0] for p in parts]), np.concatenate([p[1] for p in parts]), int(sys.argv[2]), net, 1.5e-3 if len(sys.argv) > 4 else 3e-3)
    torch.save({k: v.cpu() for k, v in net.state_dict().items()}, sys.argv[3] + '.pt')
    export(net, sys.argv[3] + '.f32')
