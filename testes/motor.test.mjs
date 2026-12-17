// Testes do motor de cálculo. Executar: node --test testes/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../iss-construcao.html", import.meta.url), "utf8");
const codigo = html.match(/<script id="motor">([\s\S]*?)<\/script>/)[1];
const M = vm.createContext({});
vm.runInContext(codigo + "\n;this.api={calcular,TABELA_PADRAO,extensoReais,parseNum,anoDoProcesso,categoriaPorArea,parseCSV,montarCSV,mesclarCSV,csvLinhaProcesso,cpfValido,cnpjValido,r2,calcularDecadencia,somarAnos,CSV_COLUNAS,nomeArquivoJson,processoNoAP,ordemNotas,ordemFolha,regraDoProcesso,CUB_PADRAO,PADROES_CUB,lerTabelaCub,mesCubDe};", M);
const A = M.api;
// Data do cálculo em 2026: regra da tabela de valores (até 31/12/2026). A regra do CUB tem testes próprios.
const base = (x) => ({ processo: "", anoManual: "", data: "2026-06-30", tipoObra: "construcao", categoria: "auto", area: 0, temMaoDeObra: false,
  usaPropria: false, usaTerceiros: false, propria: [], terceiros: [], ...x });
const calc = (p) => A.calcular(p, A.TABELA_PADRAO[A.anoDoProcesso(p.processo)]);

test("processo 6184/2025 — construção, 99 m², sem mão de obra", () => {
  const r = calc(base({ processo: "6184/2025", area: 99 }));
  assert.equal(r.categoria, "ate100");
  assert.equal(r.valorM2, 298.4);
  assert.equal(r.valorImovel, 29541.6);
  assert.equal(r.base, 29541.6);
  assert.equal(r.iss, 1477.08);
});

test("processo 3057/2026 — demolição, 282,87 m²", () => {
  const r = calc(base({ processo: "3057/2026", area: 282.87, tipoObra: "demolicao" }));
  assert.equal(r.categoria, "acima250");
  assert.equal(r.valorM2, 624.73);
  assert.equal(r.valorImovel, 176717.38);
  assert.equal(r.base, 53015.21);
  assert.equal(r.aliquota, 3);
  assert.equal(r.iss, 1590.46);
});

test("deduções aceitas e glosadas", () => {
  const r = calc(base({ processo: "1/2025", area: 99, temMaoDeObra: true, usaPropria: true, usaTerceiros: true,
    propria: [{ salario: 1000, inss: 200, fgts: 80 }, { salario: 500, inss: 0, fgts: 0, aceita: false, motivo: "x" }],
    terceiros: [{ valor: "2.000,50" }, { valor: 300, aceita: false }] }));
  assert.equal(r.propriaAceita, 1280);
  assert.equal(r.terceirosAceita, 2000.5);
  assert.equal(r.glosado, 800);
  assert.equal(r.base, 29541.6 - 3280.5);
  assert.equal(r.iss, A.r2((29541.6 - 3280.5) * 0.05));
});

test("sem mão de obra ignora lançamentos existentes", () => {
  const r = calc(base({ processo: "1/2025", area: 99, temMaoDeObra: false, usaPropria: true, propria: [{ salario: 9999 }] }));
  assert.equal(r.deducoes, 0);
  assert.equal(r.iss, 1477.08);
});

test("deduções maiores que o valor zeram a base", () => {
  const r = calc(base({ processo: "1/2025", area: 10, temMaoDeObra: true, usaTerceiros: true, terceiros: [{ valor: 100000 }] }));
  assert.equal(r.base, 0);
  assert.equal(r.iss, 0);
  assert.equal(r.deducoesExcedem, true);
});

test("ano do processo, faixas e ano inexistente", () => {
  assert.equal(A.anoDoProcesso("6184/2025"), 2025);
  assert.equal(A.anoDoProcesso("2026-123"), 2026);
  assert.equal(A.anoDoProcesso("123"), null);
  assert.equal(A.categoriaPorArea(100), "ate100");
  assert.equal(A.categoriaPorArea(100.01), "de101a250");
  assert.equal(A.categoriaPorArea(250), "de101a250");
  assert.equal(A.categoriaPorArea(250.01), "acima250");
  assert.equal(A.calcular(base({ processo: "1/2001", area: 50 }), undefined).erros.length, 1);
});

test("valor por extenso", () => {
  assert.equal(A.extensoReais(1477.08), "mil quatrocentos e setenta e sete reais e oito centavos");
  assert.equal(A.extensoReais(1590.46), "mil quinhentos e noventa reais e quarenta e seis centavos");
  assert.equal(A.extensoReais(100), "cem reais");
  assert.equal(A.extensoReais(1), "um real");
  assert.equal(A.extensoReais(0.01), "um centavo");
  assert.equal(A.extensoReais(2000000), "dois milhões de reais");
  assert.equal(A.extensoReais(176717.38), "cento e setenta e seis mil setecentos e dezessete reais e trinta e oito centavos");
  assert.equal(A.extensoReais(1100), "mil e cem reais");
});

test("CSV: montagem, leitura e mescla por ID", () => {
  const p = { ...base({ processo: "6184/2025", area: 99 }), id: "a1", requerente: 'Fulano "X"; Silva', status: "concluido", fiscal: {}, data: "2026-08-13" };
  const l1 = A.csvLinhaProcesso(p, calc(p));
  const csv = A.montarCSV([l1]);
  const lido = A.parseCSV(csv);
  assert.equal(lido.length, 2);
  assert.equal(lido[1][5], 'Fulano "X"; Silva');
  assert.equal(lido[1][22], "1477,08");
  const p2 = { ...p, id: "b2", processo: "3057/2026" };
  let m = A.mesclarCSV(csv, [A.csvLinhaProcesso(p2, calc(p2))]);
  assert.equal(A.parseCSV(m).length, 3);
  m = A.mesclarCSV(m, [A.csvLinhaProcesso({ ...p, area: 50 }, calc({ ...p, area: 50 }))]);
  assert.equal(A.parseCSV(m).length, 3);
  m = A.mesclarCSV(m, [], ["a1"]);
  assert.equal(A.parseCSV(m).length, 2);
});

test("validação de CPF/CNPJ", () => {
  assert.equal(A.cpfValido("123.456.789-09"), true);
  assert.equal(A.cpfValido("111.111.111-11"), false);
  assert.equal(A.cnpjValido("11.222.333/0001-81"), true);
  assert.equal(A.cnpjValido("11.222.333/0001-80"), false);
});

test("decadência — art. 173, I: conta de 1º/jan do ano seguinte", () => {
  const d = A.calcularDecadencia({ decAnalisar: true, decFundamento: "173", fimObra: "2020-06-15", data: "2025-12-31" });
  assert.equal(d.inicio, "2021-01-01");
  assert.equal(d.limite, "2025-12-31");
  assert.equal(d.decaido, false);
  assert.equal(A.calcularDecadencia({ decAnalisar: true, fimObra: "2020-06-15", data: "2026-01-01" }).decaido, true);
});

test("decadência — art. 150, § 4º: conta da conclusão da obra", () => {
  const d = A.calcularDecadencia({ decAnalisar: true, decFundamento: "150", fimObra: "2021-03-10", data: "2026-03-11" });
  assert.equal(d.limite, "2026-03-10");
  assert.equal(d.decaido, true);
  assert.equal(A.somarAnos("2020-02-29", 5), "2025-02-28");
});

test("decadência — data de referência própria e erros", () => {
  const d = A.calcularDecadencia({ decAnalisar: true, fimObra: "2019-01-01", data: "2030-01-01", decRef: "2024-06-01" });
  assert.equal(d.referencia, "2024-06-01");
  assert.equal(d.decaido, false);
  assert.ok(A.calcularDecadencia({ decAnalisar: true, fimObra: "", data: "2026-01-01" }).erros.length);
  assert.ok(A.calcularDecadencia({ decAnalisar: true, fimObra: "2027-01-01", data: "2026-01-01" }).erros.length);
  assert.equal(A.calcularDecadencia({ decAnalisar: false, fimObra: "2000-01-01" }).decaido, false);
});

test("decadência — só o ano da conclusão (data exata desconhecida)", () => {
  // art. 173, I: só o ano importa
  let d = A.calcularDecadencia({ decAnalisar: true, decFundamento: "173", fimObraSoAno: true, fimObraAno: "2020", fimObra: "2024-05-01", data: "2025-12-31" });
  assert.equal(d.soAno, true);
  assert.equal(d.inicio, "2021-01-01");
  assert.equal(d.limite, "2025-12-31");
  assert.equal(d.decaido, false);
  assert.equal(A.calcularDecadencia({ decAnalisar: true, fimObraSoAno: true, fimObraAno: " 2020 ", data: "2026-01-01" }).decaido, true);
  // art. 150, § 4º: conta de 31/12 do ano (a data mais tardia possível)
  d = A.calcularDecadencia({ decAnalisar: true, decFundamento: "150", fimObraSoAno: true, fimObraAno: "2020", data: "2025-12-31" });
  assert.equal(d.inicio, "2020-12-31");
  assert.equal(d.limite, "2025-12-31");
  assert.equal(d.decaido, false);
  // obra concluída no mesmo ano do lançamento não é erro; ano posterior, ano inválido ou vazio, sim
  assert.equal(A.calcularDecadencia({ decAnalisar: true, fimObraSoAno: true, fimObraAno: "2026", data: "2026-03-01" }).erros.length, 0);
  assert.match(A.calcularDecadencia({ decAnalisar: true, fimObraSoAno: true, fimObraAno: "2027", data: "2026-03-01" }).erros.join(), /ano de conclusão da obra é posterior/);
  for (const ano of ["", "12", "1850", "20a0"])
    assert.match(A.calcularDecadencia({ decAnalisar: true, fimObraSoAno: true, fimObraAno: ano, data: "2026-03-01" }).erros.join(), /Informe o ano de conclusão/, ano);
  // relatório CSV: só o ano na coluna da conclusão
  const p = base({ processo: "6184/2025", area: 99, decAnalisar: true, fimObraSoAno: true, fimObraAno: "2012", data: "2026-08-13" });
  const r = calc(p);
  assert.equal(r.iss, 0);
  const l = A.csvLinhaProcesso({ ...p, id: "x", fiscal: {} }, r);
  assert.equal(l[A.CSV_COLUNAS.indexOf("Conclusão da obra")], "2012");
  assert.equal(l[A.CSV_COLUNAS.indexOf("Prazo final para lançamento")], "31/12/2017");
});

test("decadência reconhecida zera o ISS a pagar e mantém o apurado", () => {
  const p = base({ processo: "6184/2025", area: 99, decAnalisar: true, decFundamento: "173", fimObra: "2018-05-01", data: "2026-08-13" });
  const r = calc(p);
  assert.equal(r.issApurado, 1477.08);
  assert.equal(r.iss, 0);
  assert.equal(r.decaido, true);
  const l = A.csvLinhaProcesso({ ...p, id: "x", fiscal: {} }, r, { nome: "Auditor Fixo", matricula: "1" });
  const col = n => l[A.CSV_COLUNAS.indexOf(n)];
  assert.equal(col("ISS devido (R$)"), "0,00");
  assert.equal(col("ISS apurado (R$)"), "1477,08");
  assert.equal(col("Decadência reconhecida"), "Sim");
  assert.equal(col("Prazo final para lançamento"), "31/12/2023");
  assert.equal(col("Fiscal"), "Auditor Fixo");
  assert.equal(l.length, A.CSV_COLUNAS.length);
});

test("várias unidades: cada uma na sua faixa e soma dos valores", () => {
  const p = base({ processo: "1500/2026", unidades: [{ rotulo: "CASA 01", area: 111.94 }, { rotulo: "CASA 02", area: 158.17 }] });
  const r = calc(p);
  assert.equal(r.unidades.length, 2);
  assert.equal(r.unidades[0].categoria, "de101a250");
  assert.equal(r.unidades[0].valor, 56990.89);
  assert.equal(r.unidades[1].valor, 80527.51);
  assert.equal(r.area, 270.11);
  assert.equal(r.valorImovel, 137518.4);
  assert.equal(r.iss, 6875.92);
  // faixas diferentes entre as unidades
  const r2 = calc(base({ processo: "1500/2026", unidades: [{ area: 90 }, { area: 300 }] }));
  assert.equal(r2.categoriaNome, "Por unidade");
  assert.equal(r2.valorImovel, A.r2(90 * 307.47) + A.r2(300 * 624.73));
  // faixa escolhida para uma unidade
  const r3 = calc(base({ processo: "1500/2026", unidades: [{ area: 90, categoria: "galpao" }, { area: 90 }] }));
  assert.equal(r3.unidades[0].valorM2, 270.07);
  assert.equal(r3.unidades[1].valorM2, 307.47);
});

test("nome do .json de cada processo", () => {
  const p = { id: "a1b2c3d4-0000", processo: "6184/2025" };
  assert.equal(A.nomeArquivoJson(p), "processo-6184-2025.json");
  assert.equal(A.nomeArquivoJson({ id: "a1b2c3d4-0000", processo: "" }), "processo-sem-numero-a1b2c3d4.json");
  assert.equal(A.nomeArquivoJson({ id: "x", processo: " 12/2026 (cópia) " }), "processo-12-2026 (cópia).json");
  assert.equal(A.nomeArquivoJson({ id: "x", processo: 'a:b*c?"<>|\\d.' }), "processo-abc-d.json");
  // mesmo número em outro processo: o início do ID entra no nome
  assert.equal(A.nomeArquivoJson(p, [p, { id: "ffff9999-1", processo: "6184/2025" }]), "processo-6184-2025-a1b2c3d4.json");
  assert.equal(A.nomeArquivoJson(p, [p, { id: "ffff9999-1", processo: "6185/2025" }]), "processo-6184-2025.json");
});

test("número do processo no formato do AP (NNNN/AAAA)", () => {
  assert.equal(A.processoNoAP({ processo: "283/2026" }), "283/2026");
  assert.equal(A.processoNoAP({ processo: "0283-2026" }), "283/2026");
  assert.equal(A.processoNoAP({ processo: "5555", anoManual: "2025" }), "5555/2025");   // pasta só com o número
  assert.equal(A.processoNoAP({ processo: "6184/2025 (cópia)" }), "6184/2025");
  assert.equal(A.processoNoAP({ processo: "6184/2025", anoManual: "2024" }), "6184/2025"); // o ano do número vale
});

test("notas fiscais em ordem de data de emissão", () => {
  const notas = [
    { data: "2025-03-10", nf: "15" }, { data: "", nf: "nova" }, { data: "2024-11-02", nf: "7" },
    { data: "2025-03-10", nf: "9" }, { data: "2025-01-20", nf: "2" }, { data: "", nf: "outra nova" }
  ];
  // mais antiga primeiro; na mesma data, pelo número (9 antes de 15); sem data no fim, na ordem de lançamento
  assert.deepEqual([...A.ordemNotas(notas)], [2, 4, 3, 0, 1, 5]);
  assert.deepEqual([...A.ordemNotas([])], []);
  // o cálculo não depende da ordem
  const p = base({ processo: "1/2025", area: 99, temMaoDeObra: true, usaTerceiros: true, terceiros: notas.map((n, i) => ({ ...n, valor: 100 * (i + 1) })) });
  assert.equal(calc(p).terceirosAceita, calc({ ...p, terceiros: [...p.terceiros].reverse() }).terceirosAceita);
});

test("folha de pagamento em ordem de competência", () => {
  const folha = [
    { competencia: "2025-03", nome: "Pedro Souza" }, { competencia: "", nome: "Novo" }, { competencia: "2024-12", nome: "Ana Lima" },
    { competencia: "2025-03", nome: "álvaro Dias", tipo: "rescisao" }, { competencia: "2025-03", nome: "Álvaro Dias" }, { competencia: "2025-01", nome: "Pedro Souza" }
  ];
  // competência mais antiga primeiro; na mesma, pelo nome (sem ligar para acento e maiúscula), folha antes da rescisão; sem competência no fim
  assert.deepEqual([...A.ordemFolha(folha)], [2, 5, 4, 3, 0, 1]);
  assert.deepEqual([...A.ordemFolha([])], []);
});

// ======================= Regra do CTM: CUB/m² (cálculos a partir de 01/01/2027) =======================
const cubBase = (x) => base({ data: "2027-01-15", processo: "100/2027", ...x });
const calcCub = (p, cub = A.CUB_PADRAO) => A.calcular(p, undefined, cub);

test("regra pela data do cálculo: até 31/12/2026 tabela, a partir de 01/01/2027 CUB", () => {
  assert.equal(A.regraDoProcesso({ data: "2026-12-31" }), "tabela");
  assert.equal(A.regraDoProcesso({ data: "2027-01-01" }), "cub");
  assert.equal(calc(base({ processo: "6184/2025", area: 99 })).regra, "tabela");
  assert.equal(calcCub(cubBase({ area: 1 })).regra, "cub");
});

test("CUB: exemplo do roteiro — casa de 150 m², R1-N, concluída em outubro/2026", () => {
  const p = cubBase({ area: 150, padraoCub: "R1-N", fimObra: "2026-10-20" });
  let r = calcCub(p);
  assert.deepEqual([...r.erros], []);
  assert.equal(r.cubMes, "2026-10");
  assert.equal(r.valorM2, 3127.17);
  assert.equal(r.valorImovel, 469075.5);
  assert.equal(r.base, 469075.5);
  assert.equal(r.aliquota, 5);
  assert.equal(r.iss, 23453.78);
  // com R$ 80.000,00 em notas de serviços (7.02) emitidas para a obra
  r = calcCub({ ...p, temMaoDeObra: true, usaTerceiros: true, terceiros: [{ valor: 80000 }, { valor: 5000, aceita: false, motivo: "x" }] });
  assert.equal(r.base, 389075.5);
  assert.equal(r.iss, 19453.78);
  assert.equal(r.glosado, 5000);
});

test("CUB: mês, projeto-padrão e tabela do mês obrigatórios", () => {
  let r = calcCub(cubBase({ area: 100, padraoCub: "R1-N" }));
  assert.match(r.erros.join(), /Informe a conclusão da obra/);
  r = calcCub(cubBase({ area: 100, fimObra: "2026-10-05" }));
  assert.match(r.erros.join(), /projeto-padrão/);
  r = calcCub(cubBase({ area: 100, padraoCub: "R1-N", fimObra: "2026-11-05" }));
  assert.match(r.erros.join(), /Não há CUB\/m² cadastrado para 11\/2026/);
  // mês do CUB informado pelo fiscal prevalece; só o ano da conclusão → dezembro desse ano
  r = calcCub(cubBase({ area: 100, padraoCub: "R1-N", fimObra: "2026-11-05", cubMes: "2026-10" }));
  assert.deepEqual([...r.erros], []);
  assert.equal(r.cubMesAuto, false);
  assert.equal(A.mesCubDe({ fimObraSoAno: true, fimObraAno: "2025" }), "2025-12");
});

test("CUB: unidades com projetos-padrão diferentes", () => {
  const r = calcCub(cubBase({ fimObra: "2026-10-01", padraoCub: "R1-N", unidades: [{ rotulo: "CASA", area: 100 }, { rotulo: "LOJA", area: 50, padrao: "CSL-8-N" }] }));
  assert.deepEqual([...r.erros], []);
  assert.equal(r.unidades[0].valor, 312717);
  assert.equal(r.unidades[1].valor, A.r2(50 * 2496.78));
  assert.equal(r.valorImovel, A.r2(312717 + 50 * 2496.78));
  assert.equal(r.padrao, "unidades");
});

test("CUB: decadência pelo art. 439, I, do CTM — toda a obra e só parte da área", () => {
  // toda a obra: nada a pagar e o CUB do mês não é exigido
  let r = calcCub(cubBase({ area: 100, decAnalisar: true, decFundamento: "150", fimObra: "2019-05-10" }));
  assert.equal(r.decadencia.fundamento, "173");
  assert.equal(r.decaido, true);
  assert.equal(r.iss, 0);
  assert.deepEqual([...r.erros], []);
  // só parte da área provada antiga: só ela sai da cobrança; a restante usa o CUB do mês informado
  const p = cubBase({ decAnalisar: true, decParcial: true, fimObra: "2015-03-01", padraoCub: "R1-N",
    unidades: [{ rotulo: "Área antiga", area: 120, antiga: true }, { rotulo: "Área restante", area: 80 }] });
  r = calcCub(p);
  assert.match(r.erros.join(), /mês do CUB da área restante/);
  r = calcCub({ ...p, cubMes: "2026-10" });
  assert.deepEqual([...r.erros], []);
  assert.equal(r.decaido, false);
  assert.equal(r.decaidoParcial, true);
  assert.equal(r.areaDecaida, 120);
  assert.equal(r.valorImovel, A.r2(80 * 3127.17));
  assert.equal(r.iss, A.r2(A.r2(80 * 3127.17) * 0.05));
  const l = A.csvLinhaProcesso({ ...p, cubMes: "2026-10", id: "x", fiscal: {} }, r);
  assert.equal(l[A.CSV_COLUNAS.indexOf("Decadência reconhecida")], "Em parte");
  assert.equal(l[A.CSV_COLUNAS.indexOf("Área decaída (m²)")], "120,00");
  assert.equal(l.length, A.CSV_COLUNAS.length);
  // sem decadência, a área antiga também é lançada
  r = calcCub({ ...p, cubMes: "2026-10", fimObra: "2024-03-01" });
  assert.equal(r.areaDecaida, 0);
  assert.equal(r.valorImovel, A.r2(200 * 3127.17));
});

test("CUB: construção com preço comprovado e demolição", () => {
  let r = calcCub(cubBase({ area: 150, apuracao: "preco", precoServico: "300.000,00", materiaisPrestador: 20000 }));
  assert.deepEqual([...r.erros], []);
  assert.equal(r.base, 280000);
  assert.equal(r.iss, 14000);
  // demolição: preço + materiais do desmonte recebidos pelo prestador, 5% sobre a base integral
  r = calcCub(cubBase({ area: 282.87, tipoObra: "demolicao" }));
  assert.match(r.erros.join(), /preço do serviço de demolição foi comprovado/);
  r = calcCub(cubBase({ area: 282.87, tipoObra: "demolicao", demolPreco: true, precoDemolicao: 15000, materiaisDemolicao: 3000 }));
  assert.equal(r.base, 18000);
  assert.equal(r.aliquota, 5);
  assert.equal(r.iss, 900);
  r = calcCub(cubBase({ area: 282.87, tipoObra: "demolicao", demolPreco: false, valorArbitrado: 20000 }));
  assert.equal(r.apuracao, "arbitramento");
  assert.equal(r.iss, 1000);
});

test("leitura da tabela do CUB do SINDUSCON-MG (texto do PDF)", () => {
  // valores de outubro/2026; padrões em colunas (baixo / normal / alto), sem a letra no código
  const texto = `SINDUSCON-MG
CUSTO UNITÁRIO BÁSICO DE CONSTRUÇÃO - CUB/m² - NBR 12.721:2006
Valores em R$/m² - OUTUBRO/2026
PROJETOS - PADRÃO RESIDENCIAIS
PADRÃO BAIXO  PADRÃO NORMAL  PADRÃO ALTO
R-1 2.556,11  R-1 3.127,17  R-1 3.895,27
PP-4 2.409,05  PP-4 2.955,26  R-8 3.148,04
R-8 2.270,67  R-8 2.568,85  R-16 3.229,28
PIS 1.774,77  R-16 2.499,41
PROJETOS - PADRÃO COMERCIAIS CAL (Comercial Andares Livres) e CSL (Comercial Salas e Lojas)
PADRÃO NORMAL  PADRÃO ALTO
CAL-8 2.965,34  CAL-8 3.235,19
CSL-8 2.496,78  CSL-8 2.765,23
CSL-16 3.341,86  CSL-16 3.699,32
PROJETOS - PADRÃO GALPÃO INDUSTRIAL (GI) E RESIDÊNCIA POPULAR (RP1Q)
RP1Q 2.678,25
GI 1.323,39
Variação no mês: R-8 0,45%
CUB/m² DESONERADO
R-1 2.400,00  R-1 2.950,00  R-1 3.700,00`;
  const r = A.lerTabelaCub(texto, "tabela_cub_outubro_2026.pdf");
  assert.equal(r.mes, "2026-10");
  assert.equal(r.origemMes, "nome do arquivo");
  assert.deepEqual([...r.faltando], []);
  for (const [id, v] of Object.entries(A.CUB_PADRAO["2026-10"].valores)) assert.equal(r.valores[id], v, id);
  assert.deepEqual([...r.avisos], []);
  // mês pelo texto e códigos com a letra do padrão
  const r2 = A.lerTabelaCub("CUB/m² de março de 2025\nR1-N R$ 2.900,10\nR8-N 2.300,00\nGI 1.100,00", "tabela.pdf");
  assert.equal(r2.mes, "2025-03");
  assert.equal(r2.valores["R1-N"], 2900.1);
  assert.equal(r2.valores["R8-N"], 2300);
  assert.ok(r2.faltando.includes("R1-B"));
  // só o desonerado
  const r3 = A.lerTabelaCub("CUB DESONERADO - OUTUBRO/2026\nR-1 2.400,00 R-1 2.950,00 R-1 3.700,00", "");
  assert.equal(r3.soDesonerado, true);
  assert.deepEqual(Object.keys(r3.valores), []);
});

test("leitura da tabela real do SINDUSCON-MG (texto extraído do PDF de abril/2025)", () => {
  // Texto como o pdf.js do assistente extrai de tabela_cub_abril_2025.pdf (trechos de notas omitidos).
  const texto = `CUB/m² Custos Unitários Básicos de Construção
Sinduscon-MG  Data de emissão: 05/05/2025 11:31
(NBR 12.721:2006 - CUB 2006) - Abril/2025
Os valores abaixo referem-se aos Custos Unitários Básicos de Construção (CUB/m²), calculados de acordo com a Lei Fed. nº. 4.591, de 16/12/64 e
com a Norma Técnica NBR 12.721:2006 da Associação Brasileira de Normas Técnicas (ABNT) e são correspondentes ao mês de Abril/2025.
VALORES EM R$/m²
PROJETOS - PADRÃO RESIDENCIAIS
PADRÃO BAIXO  PADRÃO NORMAL  PADRÃO ALTO
R-1  2.353,75  R-1  2.818,52  R-1  3.511,46
PP-4  2.226,28  PP-4  2.683,35  R-8  2.856,04
R-8  2.107,07  R-8  2.333,48  R-16  2.962,48
PIS  1.617,75  R-16  2.262,73
PROJETOS - PADRÃO COMERCIAIS CAL (Comercial Andares Livres) e CSL (Comercial Salas e Lojas)
PADRÃO NORMAL  PADRÃO ALTO
CAL-8  2.701,99  CAL-8  2.926,76
CSL-8  2.292,76  CSL-8  2.523,37
CSL-16  3.060,71  CSL-16  3.368,78
PROJETOS - PADRÃO GALPÃO INDUSTRIAL (GI) E RESIDÊNCIA POPULAR (RP1Q)
RP1Q  2.411,92
GI  1.238,72
Número Índice: Projeto-padrão R8-N (Abril/2025)
Número índice:  347,239 (Base Fev/2007 = 100)
Variação Global:  0,18%`;
  const esperado = { "R1-B": 2353.75, "R1-N": 2818.52, "R1-A": 3511.46, "PP-4-B": 2226.28, "PP-4-N": 2683.35, "R8-B": 2107.07, "R8-N": 2333.48,
    "R8-A": 2856.04, "R16-N": 2262.73, "R16-A": 2962.48, "CAL-8-N": 2701.99, "CAL-8-A": 2926.76, "CSL-8-N": 2292.76, "CSL-8-A": 2523.37,
    "CSL-16-N": 3060.71, "CSL-16-A": 3368.78, "PIS": 1617.75, "RP1Q": 2411.92, "GI": 1238.72 };
  for (const nome of ["tabela_cub_abril_2025.pdf", "download.pdf"]) {
    const r = A.lerTabelaCub(texto, nome);
    assert.equal(r.mes, "2025-04", nome);
    assert.deepEqual({ ...r.valores }, esperado);
    assert.deepEqual([...r.faltando], []);
    assert.deepEqual([...r.avisos], []);
  }
});
