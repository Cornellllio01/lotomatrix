import itertools, json, os
import numpy as np

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARQ = "top10_17dezenas_3863concursos.json"
MEU = [1,2,3,4,5,6,8,9,10,11,13,14,15,20,23,24,25]
ATE = max(c["concurso"] for c in json.load(open(os.path.join(RAIZ, "data", "lotofacil_cache.json"))))

with open(os.path.join(RAIZ, "data", "lotofacil_cache.json"), encoding="utf-8") as f:
    hist = sorted((c for c in json.load(f) if c["concurso"] <= ATE), key=lambda c: c["concurso"])
assert [c["concurso"] for c in hist] == list(range(1, ATE + 1)), "historico incompleto"

mask = lambda d: sum(1 << (n - 1) for n in d)
jogos = np.fromiter((mask(c) for c in itertools.combinations(range(1, 26), 17)), np.uint32)
tab = np.array([bin(i).count("1") for i in range(1 << 16)], np.uint8)
cont = np.zeros((5, len(jogos)), np.uint16)

print("Varrendo", len(jogos), "jogos...")
for i, c in enumerate(hist, 1):
    x = jogos & np.uint32(mask(c["dezenas"]))
    ac = tab[x & 0xFFFF] + tab[x >> 16]
    for k in range(5):
        cont[k] += (ac == 11 + k)
    if i % 500 == 0:
        print(i, "concursos")

escolhidos = [int(np.flatnonzero(jogos == mask(MEU))[0])]
for k in range(5):
    for j in np.argsort(-cont[k].astype(np.int32), kind="stable")[:5]:
        if int(j) not in escolhidos:
            escolhidos.append(int(j))

saida = []
for j in escolhidos:
    m = int(jogos[j])
    ct = {str(11 + k): int(cont[k, j]) for k in range(5)}
    atr = {str(k): 9999 for k in range(11, 16)}
    for atras, c in enumerate(reversed(hist)):
        a = bin(m & mask(c["dezenas"])).count("1")
        if a >= 11 and atr[str(a)] == 9999:
            atr[str(a)] = atras
    score = sum(ct[str(k)] * p for k, p in zip(range(11, 16), (1, 5, 30, 200, 1000)))
    saida.append({"score": score, "counts": ct, "dezenas": [n for n in range(1, 26) if m >> (n - 1) & 1],
                  "atraso": min(atr.values()), "atrasos": atr})
saida.sort(key=lambda g: -g["score"])

for pasta in ("resultados", os.path.join("src", "data", "resultados")):
    with open(os.path.join(RAIZ, pasta, ARQ), "w", encoding="utf-8") as f:
        json.dump(saida, f, indent=4)
for k in range(5):
    print(f"={11+k}: maximo {cont[k].max()}")
print("OK:", len(saida), "jogos gravados")
