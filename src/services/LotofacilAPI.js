import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

const JOGOS_BASE = {
  17: require('../data/resultados/top10_17dezenas_3863concursos.json'),
  18: require('../data/resultados/top10_18dezenas_3863concursos.json'),
  19: require('../data/resultados/top10_19dezenas_3863concursos.json'),
  20: require('../data/resultados/top10_20dezenas_3863concursos.json'),
};
const URL_HISTORICO = 'https://raw.githubusercontent.com/Cornellllio01/lotomatrix/master/data/lotofacil_cache.json';
const CHAVE = 'hist_lotofacil_v1';
const mascara = (d) => d.reduce((m, n) => m | (1 << (Number(n) - 1)), 0);
const bits = (m) => { let t = 0; while (m) { m &= m - 1; t++; } return t; };

async function baixarConcurso(num) {
  for (const base of ['https://servicebus2.caixa.gov.br/portaldeloterias/api/lotofacil/', 'https://loteriascaixa-api.herokuapp.com/api/lotofacil/']) {
    try {
      const { data } = await axios.get(base + num, { timeout: 10000 });
      const d = data && (data.listaDezenas || data.dezenas);
      if (d && d.length === 15) return mascara(d);
    } catch (e) {}
  }
  throw new Error('concurso nao baixado: ' + num);
}

let fila = Promise.resolve();
function carregarHistorico(ate) {
  const tarefa = fila.then(async () => {
    const salvo = await AsyncStorage.getItem(CHAVE);
    let h = salvo ? JSON.parse(salvo) : null;
    if (!h) {
      const { data } = await axios.get(URL_HISTORICO, { timeout: 30000 });
      if (!data.every((c, i) => c.concurso === i + 1)) throw new Error('historico com falhas');
      h = data.map((c) => mascara(c.dezenas));
    }
    for (let n = h.length + 1; n <= ate; n++) h.push(await baixarConcurso(n));
    await AsyncStorage.setItem(CHAVE, JSON.stringify(h));
    return h;
  });
  fila = tarefa.catch(() => {});
  return tarefa;
}

function calcularRanking(jogos, h, ate) {
  return jogos.map(({ dezenas }) => {
    const m = mascara(dezenas);
    const counts = { 11: 0, 12: 0, 13: 0, 14: 0, 15: 0 };
    const atrasos = { 11: 9999, 12: 9999, 13: 9999, 14: 9999, 15: 9999 };
    for (let i = ate - 1, atras = 0; i >= 0; i--, atras++) {
      const a = bits(m & h[i]);
      if (a >= 11) {
        counts[a]++;
        if (atrasos[a] === 9999) atrasos[a] = atras;
      }
    }
    const score = counts[15] * 1000 + counts[14] * 200 + counts[13] * 30 + counts[12] * 5 + counts[11];
    return { score, counts, dezenas, atraso: Math.min(...Object.values(atrasos)), atrasos };
  }).sort((a, b) => b.score - a.score);
}

const LotofacilAPI = {
  async buscarUltimosResultados(quantidade = 100) {
    try {
      console.log('Buscando dados da API oficial da Caixa...');

      const response = await axios.get(
        'https://servicebus2.caixa.gov.br/portaldeloterias/api/lotofacil/',
        {
          timeout: 15000,
          headers: {
            'Accept': 'application/json',
            'User-Agent': 'Mozilla/5.0'
          }
        }
      );

      if (!response.data || !response.data.numero) {
        console.log('Falha na API oficial, tentando API alternativa...');
        return await this.buscarAPIAlternativa(quantidade);
      }

      const ultimoConcurso = response.data.numero;
      console.log('Ultimo concurso (API Caixa):', ultimoConcurso);

      const resultados = [];

      resultados.push(this.formatarResultadoCaixa(response.data));

      const inicio = Math.max(1, ultimoConcurso - quantidade + 1);

      for (let num = ultimoConcurso - 1; num >= inicio; num--) {
        try {
          const res = await axios.get(
            'https://servicebus2.caixa.gov.br/portaldeloterias/api/lotofacil/' + num,
            {
              timeout: 5000,
              headers: {
                'Accept': 'application/json',
                'User-Agent': 'Mozilla/5.0'
              }
            }
          );

          if (res.data && res.data.numero) {
            resultados.push(this.formatarResultadoCaixa(res.data));
          }
        } catch (err) {
          console.log('Erro ao buscar concurso', num);
        }
      }

      console.log('Total carregado:', resultados.length, '- Ultimo:', resultados[0].concurso);
      return resultados;

    } catch (error) {
      console.error('Erro na API oficial:', error.message);
      return await this.buscarAPIAlternativa(quantidade);
    }
  },

  async buscarAPIAlternativa(quantidade) {
    try {
      console.log('Usando API alternativa...');
      const response = await axios.get(
        'https://loteriascaixa-api.herokuapp.com/api/lotofacil/latest',
        { timeout: 10000 }
      );

      if (response.data && response.data.concurso) {
        const ultimoConcurso = response.data.concurso;
        const resultados = [];
        const inicio = Math.max(1, ultimoConcurso - quantidade + 1);

        for (let num = ultimoConcurso; num >= inicio; num--) {
          try {
            const res = await axios.get(
              'https://loteriascaixa-api.herokuapp.com/api/lotofacil/' + num,
              { timeout: 5000 }
            );

            if (res.data && res.data.concurso) {
              resultados.push(this.formatarResultadoAlternativo(res.data));
            }
          } catch (err) {
            console.log('Erro ao buscar concurso', num);
          }
        }

        return resultados;
      }
    } catch (error) {
      console.error('Erro na API alternativa:', error.message);
    }

    return this.usarDadosLocais();
  },

  formatarResultadoCaixa(data) {
    if (!data || !data.numero) return null;

    const dezenas = [];
    for (let i = 0; i < 15; i++) {
      const key = 'dezena' + (i + 1);
      if (data[key]) {
        dezenas.push(parseInt(data[key]));
      } else if (data.listaDezenas && data.listaDezenas[i]) {
        dezenas.push(parseInt(data.listaDezenas[i]));
      }
    }

    const dataApuracao = data.dataApuracao || '';
    const partesData = dataApuracao.split('/');
    const dataFormatada = partesData.length === 3 ?
      partesData[0] + '/' + partesData[1] + '/' + partesData[2] : dataApuracao;

    return {
      concurso: data.numero,
      data: dataFormatada,
      dezenas: dezenas,
      acumulado: data.acumulado || false
    };
  },

  formatarResultadoAlternativo(data) {
    return {
      concurso: data.concurso,
      data: data.data || 'Sem data',
      dezenas: data.dezenas ? data.dezenas.map(n => parseInt(n)) : [],
      acumulado: data.acumulado || false
    };
  },

  usarDadosLocais() {
    try {
      console.log('Usando dados locais...');
      const combinacoesData = require('../data/combinacoes.json');
      const historico = Array.isArray(combinacoesData) ? combinacoesData : [];

      return historico.slice(-100).reverse().map((item, idx) => ({
        concurso: item.concurso || (historico.length - idx),
        data: item.data || 'Sem data',
        dezenas: item.dezenas || [],
        acumulado: false
      }));
    } catch (error) {
      return [];
    }
  },

  async fetchRemoteRankings(contest, dezenas) {
    if (!JOGOS_BASE[dezenas]) return null;
    const chave = `ranking_v5_${dezenas}_${contest}`;
    try {
      const salvo = await AsyncStorage.getItem(chave);
      if (salvo) return JSON.parse(salvo);
      const h = await carregarHistorico(contest);
      const ranking = calcularRanking(JOGOS_BASE[dezenas], h, contest);
      await AsyncStorage.setItem(chave, JSON.stringify(ranking));
      console.log(`Ranking calculado: ${dezenas}dez / concurso ${contest}`);
      return ranking;
    } catch (error) {
      console.log('Ranking indisponivel:', error.message);
      return null;
    }
  },

  // Limpa todo o cache de rankings (útil para forçar atualização manual)
  async clearRankingsCache() {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const rankingKeys = keys.filter(k => k.startsWith('ranking_'));
      if (rankingKeys.length > 0) {
        await AsyncStorage.multiRemove(rankingKeys);
        console.log(`Cache limpo: ${rankingKeys.length} entradas removidas.`);
      }
    } catch (error) {
      console.log('Erro ao limpar cache:', error.message);
    }
  }
};

export default LotofacilAPI;
