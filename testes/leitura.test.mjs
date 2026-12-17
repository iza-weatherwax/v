// Testes da leitura automática. Executar: node --test testes/*.test.mjs
// Todos os nomes, CPFs, CCIs e endereços são fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../iss-construcao.html", import.meta.url), "utf8");
const bloco = id => html.match(new RegExp(`<script id="${id}">([\\s\\S]*?)<\\/script>`))[1];
const M = vm.createContext({});
vm.runInContext(bloco("motor") + "\n" + bloco("leitura") +
  "\n;this.api={analisarProcesso,dobrar,parseArea,nomeValido,enderecosIguais,lerLinhaDigitavel,compararGuiaComIss,compararGuiasComIss,_mod10,datasAssinaturaPDF,processoDaPasta,mesmoProcesso};", M);
const { analisarProcesso, dobrar, parseArea, nomeValido, enderecosIguais, lerLinhaDigitavel, compararGuiaComIss, compararGuiasComIss, _mod10, datasAssinaturaPDF, processoDaPasta, mesmoProcesso } = M.api;
const pdf = (nome, ...paginas) => ({ nome, situacao: "lido", paginas });

const HABITE = `PREFEITURA MUNICIPAL DE ARAGUARI
SECRETARIA MUNICIPAL DE PLANEJAMENTO
ALVARÁ DE HABITE-SE E BAIXA DE CONSTRUÇÃO RESIDENCIAL
Proprietário: MARIA APARECIDA DE SOUZA
CPF: 123.456.789-09
CCI: 61234
Endereço: 100 - RUA DAS FLORES (R. DOZE - JARDIM CENTRAL) Número
Área construída: 182,50 m²
Responsável técnico: João Engenheiro Silva - CREA 12345 - CPF 987.654.321-00`;
const ALVARA = `PREFEITURA MUNICIPAL DE ARAGUARI
ALVARÁ DE CONSTRUÇÃO Nº 321/2023
Processo nº 777/2023
Proprietário: MARIA APARECIDA DE SOUZA
CPF: 123.456.789-09
CCI: 61.234
Endereço: RUA DAS FLORES (R. DOZE.
Área do terreno: 360,00 m²
Área a construir: 182,50 m²`;
const REQ = `REQUERIMENTO
Processo nº 1500/2026
Requerente: MARIA APARECIDA DE SOUZA
Endereço da obra: Rua das Flores, 100 - Jardim Central
Solicito a expedição do habite-se do imóvel acima.`;

// Linha digitável de arrecadação (prefeitura) válida para um valor.
function linhaArrecadacao(valor, seq = 1) {
  const corpo = "816" + "X" + String(Math.round(valor * 100)).padStart(11, "0") + "0001" + "20261001" + String(seq).padStart(17, "0");
  const semDv = corpo.replace("X", "");
  const barras = corpo.replace("X", String(_mod10(semDv)));
  return [0, 1, 2, 3].map(i => { const b = barras.slice(i * 11, i * 11 + 11); return b + " " + _mod10(b); }).join(" ");
}

test("utilitários: dobrar, parseArea, nome e endereço", () => {
  const s = "Área Construída ÇÃO nº";
  assert.equal(dobrar(s).length, s.length);
  assert.equal(dobrar(s), "area construida cao nº");
  assert.equal(parseArea("1.250"), 1250);
  assert.equal(parseArea("1.250,75"), 1250.75);
  assert.equal(nomeValido("MARIA APARECIDA DE SOUZA"), true);
  assert.equal(nomeValido("Maria Aparecida de Souza"), true);
  assert.equal(nomeValido("Certidão válida até"), false);
  assert.equal(nomeValido("Prefeitura Municipal"), false);
  assert.equal(nomeValido("RUA DAS FLORES"), false);
  assert.equal(enderecosIguais("1234 - RUA DAS PALMEIRAS (R. DEZ - JARDIM DAS FLORES) Número", "RUA DAS PALMEIRAS (R. DEZ."), true);
  assert.equal(enderecosIguais("Rua A, 10", "Rua B, 10"), false);
  assert.equal(enderecosIguais("Rua das Flores, 77", "Rua das Flores, 87"), false);
  assert.equal(enderecosIguais("Rua das Flores, 100 - Jardim Central", "100 - RUA DAS FLORES (R. DOZE - JARDIM CENTRAL)"), true);
});

test("caso simples: habite-se como fonte principal, conferido com o alvará de construção", () => {
  const r = analisarProcesso("1500-2026", [pdf("requerimento.pdf", REQ), pdf("habite-se.pdf", HABITE), pdf("alvara.pdf", ALVARA), { nome: "foto.jpg", situacao: "imagem" }]);
  assert.equal(r.semaforo, "verde", r.alertas.join(" | "));
  assert.equal(r.dados.processo, "1500/2026");           // da pasta, não do alvará de construção (777/2023)
  assert.equal(r.dados.requerente, "MARIA APARECIDA DE SOUZA");
  assert.equal(r.dados.documento, "123.456.789-09");      // não o CPF do engenheiro
  assert.equal(r.dados.cci, "61234");                     // 61.234 no alvará de construção é o mesmo
  assert.equal(r.dados.area, 182.5);                      // não a área do terreno
  assert.match(r.dados.endereco, /RUA DAS FLORES/);
  assert.ok(!/Número$/.test(r.dados.endereco));
  assert.ok(r.narrativa.some(n => /Documento principal — Alvará de Habite-se: habite-se\.pdf/.test(n.msg)));
  assert.ok(r.narrativa.some(n => /CCI confere com o Alvará de Construção/.test(n.msg)));
  assert.ok(r.narrativa.some(n => /Endereço da obra confere com o Alvará de Construção/.test(n.msg)));
  assert.ok(r.narrativa.some(n => /A área confere com o Alvará de Construção/.test(n.msg)));
});

test("CCIs de outros documentos e inscrição imobiliária não geram divergência", () => {
  const outros = `CERTIDÃO NEGATIVA
Confrontantes: lote CCI 82.008 e lote CCI 82.011; imóvel vizinho CCI: 84.864
Inscrição Imobiliária: 01.22215.00006.00028.0`;
  const r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE.replace("61234", "84860")), pdf("alvara.pdf", ALVARA.replace("61.234", "84.860")), pdf("certidao.pdf", outros)]);
  assert.equal(r.dados.cci, "84860");
  assert.ok(!r.alertas.some(a => /CCI/.test(a)), r.alertas.join(" | "));
  // dentro do próprio habite-se, a inscrição longa não é lida como CCI
  const r2 = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE + "\nInscrição Cadastral: 01.22215.00006.00028.0")]);
  assert.equal(r2.dados.cci, "61234");
  assert.ok(!r2.alertas.some(a => /CCI/.test(a)));
});

test("CCI diferente no alvará de construção é apontado", () => {
  const r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), pdf("alvara.pdf", ALVARA.replace("61.234", "61.999"))]);
  assert.equal(r.dados.cci, "61234");
  assert.ok(r.alertas.some(a => /CCI diferente no Alvará de Construção \(61999\)/.test(a)));
});

test("rótulo sem valor não captura a linha seguinte como nome", () => {
  const t = HABITE.replace("Proprietário: MARIA APARECIDA DE SOUZA", "Requerente:\nCertidão válida até 10/10/2026\nProprietário: MARIA APARECIDA DE SOUZA");
  const r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", t)]);
  assert.equal(r.dados.requerente, "MARIA APARECIDA DE SOUZA");
  assert.ok(!r.narrativa.some(n => /Certidão válida/.test(n.msg)));
});

test("sem habite-se: avisa e usa os demais documentos", () => {
  const r = analisarProcesso("1500-2026", [pdf("requerimento.pdf", REQ), pdf("alvara.pdf", ALVARA)]);
  assert.equal(r.semaforo, "amarelo");
  assert.ok(r.alertas.some(a => /Não encontrei o Alvará de Habite-se/.test(a)));
  assert.equal(r.dados.area, 182.5);
  assert.equal(r.dados.processo, "1500/2026");
});

test("habite-se e alvará de construção no mesmo PDF (páginas diferentes)", () => {
  const r = analisarProcesso("1500-2026", [pdf("processo-completo.pdf", REQ, HABITE, ALVARA.replace("Área a construir: 182,50", "Área a construir: 170,00"))]);
  assert.equal(r.dados.area, 182.5);
  assert.ok(r.alertas.some(a => /área do Alvará de Construção \(170,00 m²\) é diferente/.test(a)));
});

test("nota fiscal: vermelho (pulado)", () => {
  const nf = `NOTA FISCAL DE SERVIÇOS ELETRÔNICA - NFS-e
Código de Verificação: AB12CD
PRESTADOR DE SERVIÇOS: Construtora Exemplo Ltda
TOMADOR DE SERVIÇOS: Maria Aparecida de Souza`;
  const r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), pdf("nota.pdf", nf)]);
  assert.equal(r.semaforo, "vermelho");
});

test("mera menção a nota fiscal: amarelo e pergunta sem resposta", () => {
  const r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), pdf("req.pdf", REQ + "\nAnexar notas fiscais de mão de obra, se houver.")]);
  assert.equal(r.semaforo, "amarelo");
  assert.equal(r.dados.temMaoDeObra, null);
});

test("demolição e ampliação", () => {
  const dem = analisarProcesso("3057-2026", [pdf("baixa.pdf", "ALVARÁ DE BAIXA DE DEMOLIÇÃO\nProprietário: JOSÉ CARLOS PEREIRA\nCPF: 111.444.777-35\nCCI: 49999\nEndereço: Rua Exemplo, 1901\nÁrea demolida: 282,87 m²")]);
  assert.equal(dem.dados.tipoObra, "demolicao");
  assert.equal(dem.dados.area, 282.87);
  assert.equal(dem.semaforo, "verde", dem.alertas.join(" | "));
  const amp = analisarProcesso("1500-2026", [pdf("h.pdf", HABITE.replace("Área construída: 182,50 m²", "Área construída existente: 100,00 m²\nÁrea a ampliar: 40,00 m²"))]);
  assert.equal(amp.dados.area, 40);
  assert.equal(amp.semaforo, "amarelo");
});

test("várias unidades a averbar no habite-se: cálculo por unidade", () => {
  const h = HABITE.replace("Área construída: 182,50 m²", `Área a Averbar: CASA 01 - 111,94m² = 41,44% -  N° 77
Área a Averbar: CASA 02 - 158,17m² = 58,56% -  N° 87
Área a Legalizar: 270,11 m²
Área total Construída: 270,11 m²`);
  const r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", h)]);
  assert.equal(r.dados.area, 270.11);
  assert.equal(r.dados.unidades.length, 2);
  assert.equal(r.dados.unidades[1].area, 158.17);
  assert.ok(r.alertas.some(a => /decadência/.test(a)));
});

test("dados faltando e CPF inválido", () => {
  const r = analisarProcesso("pasta sem numero", [pdf("r.pdf", "ALVARÁ DE HABITE-SE\nProprietário: JOSÉ DA SILVA\nCPF: 123.456.789-00")]);
  assert.equal(r.semaforo, "amarelo");
  assert.deepEqual([...r.faltando], ["número do processo (no nome da pasta)", "CPF/CNPJ válido do requerente", "CCI", "endereço da obra", "área construída"]);
  assert.ok(r.alertas.some(a => /dígitos verificadores inválidos/.test(a)));
});

test("linha digitável: valor lido e dígitos conferidos", () => {
  const l = linhaArrecadacao(1460.48);
  assert.equal(lerLinhaDigitavel(l).valor, 1460.48);
  assert.equal(lerLinhaDigitavel(l.replace(/^8/, "9")), null);                  // não é arrecadação
  assert.equal(lerLinhaDigitavel(l.slice(0, -1) + ((Number(l.slice(-1)) + 1) % 10)), null); // dígito errado
});

test("boleto sem ISS (taxa de alvará): só aviso, sem guia e sem 'pago'", () => {
  const boleto = `PREFEITURA MUNICIPAL DE ARAGUARI
DOCUMENTO DE ARRECADAÇÃO MUNICIPAL
Receita: TAXA DE LICENÇA PARA EXECUÇÃO DE OBRAS
Vencimento: 30/10/2026   Valor do documento: R$ 250,00
Autenticação mecânica
${linhaArrecadacao(250)}`;
  const r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), pdf("Boleto Alvara Construção.pdf", boleto)]);
  assert.equal(r.guias.length, 0);
  const avisosBoleto = r.avisos.filter(a => /Boleto/.test(a));
  assert.equal(avisosBoleto.length, 1);
  assert.match(avisosBoleto[0], /não indica ISS/);
  assert.equal(r.semaforo, "verde", r.alertas.join(" | "));
});

test("guia de ISS (I.S.S.) pela linha digitável e comparação com o ISS devido", () => {
  const guia = `DOCUMENTO DE ARRECADAÇÃO MUNICIPAL
Tributo: I.S.S. - CONSTRUÇÃO CIVIL
Vencimento: 30/10/2026
Autenticação mecânica
${linhaArrecadacao(4645.72)}`;
  const r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), pdf("documento3.pdf", guia)]);
  assert.equal(r.guias.length, 1);
  assert.equal(r.guias[0].total, 4645.72);
  assert.equal(r.guias[0].pago, false);
  assert.equal(r.guias[0].carne, false);
  assert.equal(r.semaforo, "amarelo");
  assert.equal(compararGuiaComIss(r.guias[0], 4645.72).t, "ok");
  const c = compararGuiaComIss(r.guias[0], 4000);
  assert.equal(c.t, "alerta");
  assert.match(c.msg, /diferença de R\$ 645,72 a mais/);
});

test("carnê de ISS com parcelas: soma comparada com o ISS devido", () => {
  const carne = `CARNÊ DE ISS - IMPOSTO SOBRE SERVIÇOS
Parcela 1/3  Vencimento: 10/11/2026
${linhaArrecadacao(1548.57)}
Parcela 2/3  Vencimento: 10/12/2026
${linhaArrecadacao(1548.57, 2)}
Parcela 3/3  Vencimento: 10/01/2027
${linhaArrecadacao(1548.58, 3)}`;
  const r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), pdf("carne.pdf", carne)]);
  const g = r.guias[0];
  assert.equal(g.carne, true);
  assert.equal(g.valores.length, 3);
  assert.equal(g.valores[2].rotulo, "parcela 3/3");
  assert.equal(g.total, 4645.72);
  assert.equal(compararGuiaComIss(g, 4645.72).t, "ok");
  assert.equal(compararGuiaComIss(g, 5000).t, "alerta");
  // comprovante de pagamento
  const r2 = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), pdf("c.pdf", carne + "\nComprovante de pagamento")]);
  assert.equal(r2.guias[0].pago, true);
});

test("guia pelo nome, escaneada, e requerimento que só menciona a guia", () => {
  let r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), { nome: "iss_pago.pdf", situacao: "escaneado", paginas: [] }]);
  assert.ok(r.alertas.some(a => /parece ser uma guia de ISS \(pelo nome\)/.test(a)));
  r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), pdf("comissao.pdf", REQ + "\nApós o pagamento da guia de recolhimento do ISS será expedido o habite-se.")]);
  assert.equal(r.guias.length, 0);
  assert.equal(r.semaforo, "verde", r.alertas.join(" | "));
});

test("linha digitável de boleto bancário com ruído de OCR", () => {
  // linha fictícia válida (banco 756), valor 4.026,40, gerada com os dígitos corretos
  const mod10 = s => { let soma = 0, p = 2; for (let i = s.length - 1; i >= 0; i--) { let x = +s[i] * p; if (x > 9) x = Math.floor(x / 10) + x % 10; soma += x; p = p === 2 ? 1 : 2; } return (10 - soma % 10) % 10; };
  const dvg = b => { let soma = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { soma += +b[i] * p; p = p === 9 ? 2 : p + 1; } const d = 11 - soma % 11; return d === 0 || d === 10 || d === 11 ? 1 : d; };
  const banco = "7569", fatorValor = "1582" + "0000402640", livre = "1234567890123456789012345";
  const geral = dvg(banco + fatorValor + livre);
  const c1 = banco + livre.slice(0, 5), c2 = livre.slice(5, 15), c3 = livre.slice(15, 25);
  const linha = c1 + mod10(c1) + c2 + mod10(c2) + c3 + mod10(c3) + geral + fatorValor;
  assert.equal(linha.length, 47);
  assert.equal(lerLinhaDigitavel(linha).valor, 4026.4);
  // dígito geral errado é rejeitado
  assert.equal(lerLinhaDigitavel(linha.slice(0, 32) + ((+linha[32] + 1) % 10) + linha.slice(33)), null);
  // "7T56-0 7T569..." (OCR) com o código do banco colado antes
  const ocr = "WsICOOB -\n7T56-0 7T" + linha.slice(1);
  const M2 = vm.createContext({}); vm.runInContext(bloco("motor") + bloco("leitura") + ";this.f=extrairLinhasDigitaveis;", M2);
  const achadas = M2.f(ocr);
  assert.equal(achadas.length, 1);
  assert.equal(achadas[0].valor, 4026.4);
});

test("página lida por OCR: aviso na narração e alerta se for o habite-se", () => {
  const r = analisarProcesso("1500-2026", [{ nome: "habite-se.pdf", situacao: "lido", paginas: [HABITE], paginasOcr: [1] }]);
  assert.ok(r.narrativa.some(n => /lido por reconhecimento de imagem \(OCR\)/.test(n.msg)));
  assert.ok(r.alertas.some(a => /Alvará de Habite-se foi lido por reconhecimento de imagem/.test(a)));
});

test("várias guias: uma por unidade e a soma com o ISS total", () => {
  const g = (arquivo, valor) => ({ arquivo, carne: false, valores: [{ valor }], total: valor });
  const unid = [{ rotulo: "CASA 01", iss: 2849.54 }, { rotulo: "CASA 02", iss: 4026.38 }];
  // uma guia por unidade
  let r = compararGuiasComIss([g("dam1.pdf", 2849.54), g("dam2.pdf", 4026.38)], 6875.92, unid);
  assert.ok(r.every(c => c.t !== "alerta"), JSON.stringify(r));
  // só a guia da 2ª unidade: confere com a unidade, mas a soma não cobre o total
  r = compararGuiasComIss([g("dam2.pdf", 4026.38)], 6875.92, unid);
  assert.equal(r[0].t, "ok");
  assert.match(r[0].msg, /unidade CASA 02/);
  assert.ok(r.some(c => c.t === "alerta" && /Sem guia: CASA 01 \(ISS de R\$ 2\.849,54\)/.test(c.msg)), JSON.stringify(r));
  // guia com valor errado
  r = compararGuiasComIss([g("dam.pdf", 4026.40)], 4645.72, []);
  assert.equal(r[0].t, "alerta");
  assert.match(r[0].msg, /^A guia de ISS \(dam\.pdf\) cobra R\$ 4\.026,40/);
});

test("documentos anexados várias vezes: arquivo idêntico e o mesmo carnê não contam duas vezes", () => {
  const carne = `CARNÊ DE ISS - IMPOSTO SOBRE SERVIÇOS
Parcela 1/2  Vencimento: 10/11/2026
${linhaArrecadacao(2322.86, 1)}
Parcela 2/2  Vencimento: 10/12/2026
${linhaArrecadacao(2322.86, 2)}`;
  // 1) o mesmo arquivo anexado duas vezes (mesmo hash)
  let r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), { ...pdf("carne.pdf", carne), hash: "abc" }, { ...pdf("carne (1).pdf", carne), hash: "abc" }]);
  assert.equal(r.guias.length, 1);
  assert.equal(r.guias[0].total, 4645.72);
  assert.ok(r.avisos.some(a => /“carne \(1\)\.pdf” é idêntico a “carne\.pdf”/.test(a)));
  assert.equal(compararGuiasComIss(r.guias, 4645.72).every(c => c.t !== "alerta"), true);
  // 2) o mesmo carnê digitalizado de novo (texto diferente, mesmas linhas digitáveis)
  r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), pdf("carne.pdf", carne), pdf("scan carne ISS.pdf", "Digitalizado em 01/10/2026\n" + carne)]);
  assert.equal(r.guias.length, 1);
  assert.ok(r.avisos.some(a => /repete o carnê de ISS de “carne\.pdf”/.test(a)));
  // 3) arquivo com uma parcela repetida e uma nova: só a nova entra
  const parcela2e3 = `CARNÊ DE ISS\nParcela 2/2\n${linhaArrecadacao(2322.86, 2)}\nParcela extra 3/3\n${linhaArrecadacao(100, 3)}`;
  r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), pdf("carne.pdf", carne), pdf("outro.pdf", parcela2e3)]);
  assert.equal(r.guias.length, 2);
  assert.equal(r.guias[1].total, 100);
  assert.ok(r.narrativa.some(n => /1 parcela\(s\) de “outro\.pdf” já estavam em “carne\.pdf”/.test(n.msg)));
});

test("guia de ISS só com código de barras numa página que menciona ISS", () => {
  // matrícula do imóvel: ISSQN nos emolumentos do cartório, guia do ITBI, vencimento e "pago em" — não é guia de ISS
  const matricula = `REGISTRO DE IMÓVEIS DA COMARCA DE ARAGUARI
CERTIDÃO DE INTEIRO TEOR — MATRÍCULA Nº 12.345
R-3-12.345 — ALIENAÇÃO FIDUCIÁRIA: valor da dívida R$ 150.000,00, vencimento da primeira prestação em 10/05/2020.
AV-4 — ITBI pago em 02/03/2020, conforme guia de recolhimento nº 998877.
Emolumentos: R$ 45,10 — Taxa de Fiscalização Judiciária: R$ 15,00 — ISSQN: R$ 2,25 — Total: R$ 62,35`;
  let r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), pdf("matricula.pdf", matricula)]);
  assert.equal(r.guias.length, 0);
  assert.equal(r.semaforo, "verde", r.alertas.join(" | "));
  assert.ok(!r.avisos.some(a => /matricula/.test(a)), r.avisos.join(" | "));
  // guia de ISS sem código de barras legível: não é guia, só um aviso para conhecimento
  const guiaTexto = "GUIA DE RECOLHIMENTO - ISSQN\nVencimento: 30/10/2026\nValor total: R$ 4.645,72\nCódigo de barras";
  r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), pdf("guia iss.pdf", guiaTexto)]);
  assert.equal(r.guias.length, 0);
  assert.equal(r.semaforo, "verde", r.alertas.join(" | "));
  assert.ok(r.avisos.some(a => /“guia iss\.pdf” menciona ISS e parece guia ou boleto, mas não encontrei código de barras/.test(a)));
  // um PDF com vários documentos: o código de barras da taxa (página sem ISS) não vira guia de ISS por causa da matrícula
  const taxa = `DOCUMENTO DE ARRECADAÇÃO MUNICIPAL\nReceita: TAXA DE LICENÇA PARA EXECUÇÃO DE OBRAS\nVencimento: 30/10/2026\n${linhaArrecadacao(250)}`;
  r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), pdf("processo.pdf", taxa, matricula)]);
  assert.equal(r.guias.length, 0);
  assert.ok(r.avisos.some(a => /“processo\.pdf” tem código de barras, mas não indica ISS/.test(a)));
  // guia de ISS e taxa no mesmo PDF: só o código de barras da página do ISS conta
  const guiaIss = `DOCUMENTO DE ARRECADAÇÃO MUNICIPAL\nTributo: ISSQN — construção civil\nVencimento: 30/10/2026\n${linhaArrecadacao(4645.72, 7)}`;
  r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), pdf("processo.pdf", taxa, guiaIss)]);
  assert.equal(r.guias.length, 1);
  assert.equal(r.guias[0].total, 4645.72);
  assert.equal(r.guias[0].pagina, 2);
  assert.ok(r.narrativa.some(n => /1 código\(s\) de barras de “processo\.pdf” estão em página\(s\) que não indicam ISS/.test(n.msg)));
});

test("o tipo do imposto: ISS sozinho, ISSQN, I.S.S. e imposto sobre serviços", () => {
  const M3 = vm.createContext({}); vm.runInContext(bloco("motor") + bloco("leitura") + ";this.re=RE_MENCAO_ISS;", M3);
  for (const t of ["carne de iss", "tributo: issqn", "i.s.s. construcao", "imposto sobre servicos"]) assert.ok(M3.re.test(t), t);
  for (const t of ["comissao", "permissao", "taxa de licenca"]) assert.ok(!M3.re.test(t), t);
});

test("formato do alvará da prefeitura: 'Concedido a' e 'Local da construção' em duas linhas", () => {
  const formato = titulo => `Prefeitura Municipal de Araguari
Estado de Minas Gerais
${titulo}
Nº DO ALVARÁ: 0999/2025 Nº DO PROCESSO: 1234/2025
O PREFEITO MUNICIPAL, USANDO DE SUAS ATRIBUIÇÕES RESOLVE CONCEDER LICENÇA PARA
CONSTRUÇÃO CONFORME ABAIXO DESCRITO.
CONCEDIDO A: EXEMPLO INCORPORACOES LTDA - CNPJ: 11.222.333/0001-81
CARACTERÍSTICAS:
Local da construção: RUA DAS FLORES - Nº 100 - LOTE X-1 - QUADRA 5 - BAIRRO PARQUE
DOS IPES
Área total do terreno: 160,00 m²
Área a construir: 69,99 m²
PROJETO:
RT pela Obra:FULANO DE TAL
Autor do Projeto: FULANO DE TAL
Mariel Exemplo da Silva
Secretária de Planejamento`;
  const r = analisarProcesso("1234-2025", [pdf("habite.pdf", formato("ALVARÁ DE HABITE-SE E BAIXA DE CONSTRUÇÃO RESIDENCIAL")), pdf("alvara.pdf", formato("ALVARÁ DE LICENÇA PARA CONSTRUÇÃO RESIDENCIAL"))]);
  assert.equal(r.dados.requerente, "EXEMPLO INCORPORACOES LTDA");
  assert.equal(r.dados.documento, "11.222.333/0001-81");
  assert.equal(r.dados.endereco, "RUA DAS FLORES - Nº 100 - LOTE X-1 - QUADRA 5 - BAIRRO PARQUE DOS IPES");
  assert.equal(r.dados.area, 69.99);
  assert.ok(r.narrativa.some(n => /Requerente confere com o Alvará de Construção/.test(n.msg)));
});

test("número do processo só pelo nome da pasta (ex.: 5555) e ano pelos documentos", () => {
  let r = analisarProcesso("5555", [pdf("habite.pdf", HABITE + "\nNº DO PROCESSO: 5555/2026")]);
  assert.equal(r.dados.processo, "5555");
  assert.equal(r.dados.anoManual, "2026");
  assert.ok(!r.alertas.some(a => /ano do processo/.test(a)), r.alertas.join(" | "));
  // sem o ano nos documentos: usa o ano atual e avisa
  r = analisarProcesso("5555", [pdf("habite.pdf", HABITE)]);
  assert.equal(r.dados.processo, "5555");
  assert.equal(r.dados.anoManual, String(new Date().getFullYear()));
  assert.ok(r.alertas.some(a => /Não encontrei o ano do processo 5555/.test(a)));
  // o processo do alvará de construção (outro número) não muda nada
  r = analisarProcesso("5555", [pdf("habite.pdf", HABITE + "\nProcesso nº 5555/2025"), pdf("alvara.pdf", ALVARA)]);
  assert.equal(r.dados.processo, "5555");
  assert.equal(r.dados.anoManual, "2025");
});

// Datas do ano passado: sempre no passado e a menos de 5 anos (o resultado não muda com o passar do tempo).
const ANO = new Date().getFullYear() - 1;
const ALVARA_PREF = titulo => `Prefeitura Municipal de Araguari
Estado de Minas Gerais
${titulo}
Nº DO ALVARÁ: 0999/${ANO} Nº DO PROCESSO: 1234/${ANO}
CONCEDIDO A: EXEMPLO INCORPORACOES LTDA - CNPJ: 11.222.333/0001-81
Local da construção: RUA DAS FLORES - Nº 100 - BAIRRO PARQUE
Área total construída: 69,99 m²
Mariel Exemplo da Silva
Secretária de Planejamento`;

test("habite-se: a data do alvará é a conclusão da obra (fato gerador)", () => {
  let r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE + `\nAraguari, 1º de janeiro de ${ANO}.`)]);
  assert.equal(r.dados.fimObra, `${ANO}-01-01`);
  assert.equal(r.dados.decAnalisar, undefined);
  assert.equal(r.semaforo, "verde", r.alertas.join(" | "));
  assert.ok(r.narrativa.some(n => /Conclusão da obra \(fato gerador\): 01\/01\/\d{4} — data do Alvará de Habite-se \(não encontrei assinatura digital\)/.test(n.msg)));
  r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE + `\nData de emissão: 02/01/${ANO}\nCertidão válida até 31/12/2099`)]);
  assert.equal(r.dados.fimObra, `${ANO}-01-02`);
  // sem data: só um aviso, o caso continua simples
  r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE)]);
  assert.equal(r.dados.fimObra, undefined);
  assert.ok(r.avisos.some(a => /Não encontrei a data do Alvará de Habite-se/.test(a)));
  assert.equal(r.semaforo, "verde");
});

test("habite-se: a data da assinatura digital tem preferência sobre a do alvará", () => {
  // assinatura estampada na página (a mais recente vale); a data de uma norma citada não conta
  const t = HABITE + `\nAraguari, 1º de janeiro de ${ANO}.\nDocumento assinado eletronicamente conforme o Decreto nº 1.234, de 15/04/2019.
Documento assinado digitalmente por MARIEL EXEMPLO DA SILVA em 02/01/${ANO} às 10:15
Assinado de forma digital por FULANO DE TAL:12345678909 Dados: ${ANO}.01.03 11:20:00 -03'00'`;
  let r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", t)]);
  assert.equal(r.dados.fimObra, `${ANO}-01-03`);
  assert.ok(r.narrativa.some(n => /data da assinatura digital do Alvará de Habite-se \(a mais recente; há também 02\/01\//.test(n.msg)), JSON.stringify(r.narrativa.map(n => n.msg)));
  // assinatura digital do PDF (fora do texto da página)
  const hab = { ...pdf("habite-se.pdf", HABITE + `\nAraguari, 1º de janeiro de ${ANO}.`), assinaturas: [`${ANO}-01-04`] };
  r = analisarProcesso("1500-2026", [hab]);
  assert.equal(r.dados.fimObra, `${ANO}-01-04`);
  // a norma citada antes da data da assinatura não a invalida
  r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE + `\nAssinado digitalmente conforme MP nº 2.200-2/2001, em 05/01/${ANO}.`)]);
  assert.equal(r.dados.fimObra, `${ANO}-01-05`);
  // num arquivo que reúne vários documentos, a assinatura do arquivo não é atribuída ao habite-se
  r = analisarProcesso("1500-2026", [{ ...pdf("processo.pdf", REQ, HABITE + `\nAraguari, 1º de janeiro de ${ANO}.`), assinaturas: [`${ANO}-01-04`] }]);
  assert.equal(r.dados.fimObra, `${ANO}-01-01`);
});

test("datas das assinaturas digitais no PDF (dicionário de assinatura)", () => {
  const txt = `%PDF-1.7\n1 0 obj\n<</Type/Annot/Subtype/Text/M(D:20200101000000)>>\nendobj\n7 0 obj\n<</Type/Sig/Filter/Adobe.PPKLite/ByteRange [0 120 400 80]/Contents <3082ab00>/M(D:20260315103245-03'00')/Name(FULANO)>>\nendobj\n` +
    `9 0 obj\n<</Type /Sig /ByteRange [0 1 2 3] /M (D:20260316090000Z)>>\nendobj\n`;
  assert.deepEqual([...datasAssinaturaPDF(new TextEncoder().encode(txt))], ["2026-03-15", "2026-03-16"]);
  assert.deepEqual([...datasAssinaturaPDF(new TextEncoder().encode("%PDF-1.4 sem assinatura /M(D:20200101)"))], []);
});

test("habite-se antigo: decadência marcada para análise", () => {
  const r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE + "\nAraguari, 10 de janeiro de 2019.")]);
  assert.equal(r.dados.fimObra, "2019-01-10");
  assert.equal(r.dados.decAnalisar, true);
  assert.equal(r.semaforo, "amarelo");
  assert.ok(r.alertas.some(a => /prazo para lançar o ISS terminou em 31\/12\/2024/.test(a)), r.alertas.join(" | "));
});

test("Alvará de Legalização: construção antiga, decadência marcada e sem data de conclusão", () => {
  let r = analisarProcesso("1234-2026", [pdf("legalizacao.pdf", ALVARA_PREF("ALVARÁ DE LEGALIZAÇÃO RESIDENCIAL UNIFAMILIAR") + `\nAraguari, 1º de janeiro de ${ANO}.`)]);
  assert.equal(r.dados.decAnalisar, true);
  assert.equal(r.dados.fimObra, undefined);
  assert.equal(r.dados.requerente, "EXEMPLO INCORPORACOES LTDA");
  assert.equal(r.dados.area, 69.99);
  assert.equal(r.semaforo, "amarelo");
  assert.ok(r.narrativa.some(n => /Documento principal — Alvará de Legalização: legalizacao\.pdf/.test(n.msg)));
  assert.ok(r.narrativa.some(n => /Requerente: EXEMPLO INCORPORACOES LTDA \(Alvará de Legalização\)/.test(n.msg)));
  assert.ok(r.alertas.some(a => /Alvará de Legalização .*ISS provavelmente decaiu/.test(a)));
  assert.ok(!r.alertas.some(a => /Não encontrei o Alvará de Habite-se/.test(a)), r.alertas.join(" | "));
  assert.equal(r.alertas.filter(a => /decad/.test(a)).length, 1, r.alertas.join(" | "));
  // com habite-se também: a data do habite-se não vira conclusão da obra
  r = analisarProcesso("1234-2026", [pdf("legalizacao.pdf", ALVARA_PREF("ALVARÁ DE LEGALIZAÇÃO RESIDENCIAL UNIFAMILIAR")),
    pdf("habite.pdf", ALVARA_PREF("ALVARÁ DE HABITE-SE E BAIXA DE CONSTRUÇÃO RESIDENCIAL") + `\nAraguari, 1º de janeiro de ${ANO}.`)]);
  assert.equal(r.dados.decAnalisar, true);
  assert.equal(r.dados.fimObra, undefined);
  assert.ok(r.narrativa.some(n => /Documento principal — Alvará de Habite-se: habite\.pdf \(pág\. 1\); Alvará de Legalização: legalizacao\.pdf/.test(n.msg)));
  assert.ok(r.narrativa.some(n => /Não foi usada como conclusão da obra/.test(n.msg)));
});

test("lote: número do processo pela pasta e processos que já existem", () => {
  assert.equal(processoDaPasta("5555-2026"), "5555/2026");
  assert.equal(processoDaPasta("Processo 0123_2025"), "123/2025");
  assert.equal(processoDaPasta("5555"), "5555");
  assert.equal(processoDaPasta("sem numero"), null);
  // o número da pasta é o mesmo que a análise usa
  for (const pasta of ["5555-2026", "5555", "Processo 0123_2025"]) {
    const r = analisarProcesso(pasta, [pdf("habite-se.pdf", HABITE + "\nNº DO PROCESSO: 5555/2026")]);
    assert.equal(r.dados.processo, processoDaPasta(pasta), pasta);
  }
  assert.equal(mesmoProcesso("5555/2026", "5555-2026"), true);
  assert.equal(mesmoProcesso("05555/2026", "5555/2026"), true);
  assert.equal(mesmoProcesso("5555", "5555/2026"), true);    // sem ano: vale qualquer ano
  assert.equal(mesmoProcesso("5555/2025", "5555/2026"), false);
  assert.equal(mesmoProcesso("5555/2026", "5556/2026"), false);
  assert.equal(mesmoProcesso("5555/2026 (cópia)", "5555/2026"), false);
  assert.equal(mesmoProcesso("", "5555"), false);
});

// Notas fiscais de serviço fictícias: formato municipal ("Rótulo: valor") e em grade (estilo do DANFSe nacional).
const NFSE_MUNICIPAL = `PREFEITURA MUNICIPAL DE ARAGUARI
NOTA FISCAL DE SERVIÇOS ELETRÔNICA - NFS-e
Número da Nota: 000152
Data e Hora de Emissão: 10/03/2026 14:05:33
Código de Verificação: AB12-CD34
PRESTADOR DE SERVIÇOS
Nome/Razão Social: CONSTRUTORA EXEMPLO LTDA
CPF/CNPJ: 11.222.333/0001-81  Inscrição Municipal: 4.567
Endereço: RUA A, 10 - CENTRO  Município: ARAGUARI - MG
TOMADOR DE SERVIÇOS
Nome/Razão Social: MARIA APARECIDA DE SOUZA
CPF/CNPJ: 123.456.789-09
Endereço: RUA DAS FLORES, 100  Município: ARAGUARI - MG
DISCRIMINAÇÃO DOS SERVIÇOS
Mão de obra de pedreiro na obra da Rua das Flores, 100.
VALOR TOTAL DA NOTA = R$ 15.000,00
Valor dos Serviços: R$ 15.000,00  Base de Cálculo: R$ 15.000,00  Alíquota: 5,00%  Valor do ISS: R$ 750,00`;
const DANFSE = `DANFSe v1.0
Documento Auxiliar da NFS-e
Chave de Acesso da NFS-e
31470032211444777000161000000000000926030000000013
Número da NFS-e  Competência da NFS-e  Data e Hora da emissão da NFS-e
9  01/02/2026  05/02/2026 09:15:00
EMITENTE DA NFS-e
CNPJ / CPF / NIF  Inscrição Municipal  Telefone
11.444.777/0001-61  7788  (34) 3241-0000
Nome / Nome Empresarial  E-mail
HIDRO INSTALAÇÕES LTDA  contato@hidro.com.br
Endereço  Município  CEP
RUA B, 20 - CENTRO  Araguari - MG  38440-000
TOMADOR DO SERVIÇO
CNPJ / CPF / NIF  Inscrição Municipal  Telefone
123.456.789-09
Nome / Nome Empresarial  E-mail
MARIA APARECIDA DE SOUZA
SERVIÇO PRESTADO
Código de Tributação Nacional  Local da Prestação
07.02.01  Araguari - MG
Descrição do Serviço
Instalações hidráulicas na obra da Rua das Flores, 100.
TRIBUTAÇÃO MUNICIPAL
Município de Incidência do ISSQN
Araguari - MG
VALOR TOTAL DA NFS-E
Valor do Serviço  Desconto Condicionado  Desconto Incondicionado
R$ 3.200,00  R$ 0,00  R$ 0,00
Valor Líquido da NFS-e
R$ 3.200,00`;

test("notas fiscais de serviço: lidas e lançadas no Anexo II para conferência", () => {
  const r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), pdf("nota 152.pdf", NFSE_MUNICIPAL), pdf("danfse 9.pdf", DANFSE)]);
  assert.equal(r.semaforo, "amarelo");
  assert.equal(r.dados.temMaoDeObra, true);
  assert.equal(r.dados.usaTerceiros, true);
  const ns = r.dados.terceiros;
  assert.equal(ns.length, 2);
  assert.deepEqual({ ...ns[0], lida: undefined }, { data: "2026-03-10", nf: "152", codMob: "4.567", razao: "CONSTRUTORA EXEMPLO LTDA", valor: 15000, aceita: true, motivo: "", lida: undefined });
  assert.deepEqual({ ...ns[1], lida: undefined }, { data: "2026-02-05", nf: "9", codMob: "7788", razao: "HIDRO INSTALAÇÕES LTDA", valor: 3200, aceita: true, motivo: "", lida: undefined });
  assert.equal(ns[1].lida, "danfse 9.pdf, pág. 1");
  assert.ok(r.alertas.some(a => /Li 2 nota\(s\) fiscal\(is\) de serviço e lancei no Anexo II/.test(a)));
  // tomador = requerente, prestador e ISS em Araguari, campos completos: nenhum outro alerta das notas
  assert.equal(r.alertas.filter(a => /nota fiscal nº/i.test(a)).length, 0, r.alertas.join(" | "));
  assert.ok(r.narrativa.some(n => /Nota fiscal nº 152 de 10\/03\/2026 — CONSTRUTORA EXEMPLO LTDA \(inscrição municipal 4\.567\): R\$ 15\.000,00/.test(n.msg)));
});

test("notas fiscais: alertas para o fiscal conferir", () => {
  const outra = NFSE_MUNICIPAL.replace("Município: ARAGUARI - MG\nTOMADOR", "Município: UBERLÂNDIA - MG\nTOMADOR")
    .replace("123.456.789-09", "987.654.321-00").replace("Nome/Razão Social: MARIA APARECIDA DE SOUZA", "Nome/Razão Social: JOÃO TERCEIRO")
    + "\nNFS-e CANCELADA";
  const semValor = DANFSE.replace(/Valor do Serviço[\s\S]*$/, "").replace("05/02/2026 09:15:00", "");
  const r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), pdf("a.pdf", outra), pdf("b.pdf", semValor), pdf("a (1).pdf", "Digitalizado em 12/03/2026\n" + outra)]);
  const ns = r.dados.terceiros;
  assert.equal(ns.length, 2);                               // a cópia da nota 152 não entra de novo
  assert.equal(ns[0].codMob, "");                            // inscrição de outro município não vira código mobiliário
  const a = r.alertas.join(" | ");
  assert.match(a, /nº 152 \(a\.pdf, pág\. 1\): prestador de outro município \(UBERLÂNDIA - MG\)/);
  assert.match(a, /nº 152 .* parece estar cancelada/);
  assert.match(a, /nº 152 .* tem como tomador JOÃO TERCEIRO \(987\.654\.321-00\), e não o requerente \(123\.456\.789-09\)/);
  assert.match(a, /nº 9 \(b\.pdf, pág\. 1\): não encontrei valor/);
  assert.match(a, /nº 9 .* não encontrei a data de emissão; usei a da competência/);
  assert.equal(ns[1].data, "2026-02-01");
  assert.ok(r.avisos.some(v => /nº 152 \(a \(1\)\.pdf, pág\. 1\) repete a de “a\.pdf”/.test(v)), r.avisos.join(" | "));
});

test("notas fiscais com folha de pagamento: continua pulado, com as notas prontas para o rascunho", () => {
  const r = analisarProcesso("1500-2026", [pdf("habite-se.pdf", HABITE), pdf("nota.pdf", NFSE_MUNICIPAL), pdf("folha.pdf", "RECIBO DE PAGAMENTO DE SALÁRIO\nFuncionário: José")]);
  assert.equal(r.semaforo, "vermelho");
  assert.equal(r.dados.terceiros.length, 1);
  assert.ok(r.narrativa.some(n => /indícios de folha de pagamento .* As 1 nota\(s\) fiscal\(is\) de serviço lida\(s\) já entram no Anexo II/.test(n.msg)));
});

// ======================= Regra do CTM (CUB/m²): rascunhos a partir de 01/01/2027 =======================
const EM_2027 = { hoje: "2027-02-01" };

test("CUB: projeto-padrão indicado no habite-se pela Secretaria de Planejamento", () => {
  let r = analisarProcesso("1500-2027", [pdf("habite-se.pdf", HABITE + "\nProjeto-padrão (NBR 12721): R1-N")], EM_2027);
  assert.equal(r.dados.padraoCub, "R1-N");
  assert.ok(r.narrativa.some(n => /Projeto-padrão do CUB: R1-N – Residência unifamiliar – padrão normal/.test(n.msg)));
  assert.equal(r.semaforo, "verde", r.alertas.join(" | "));
  // R-8-A, CSL-16-N e GI (este só depois de "projeto-padrão")
  assert.equal(analisarProcesso("1500-2027", [pdf("h.pdf", HABITE + "\nPadrão: R-8-A")], EM_2027).dados.padraoCub, "R8-A");
  assert.equal(analisarProcesso("1500-2027", [pdf("h.pdf", HABITE + "\nEnquadramento CSL-16-N")], EM_2027).dados.padraoCub, "CSL-16-N");
  assert.equal(analisarProcesso("1500-2027", [pdf("h.pdf", HABITE + "\nProjeto-padrão: GI")], EM_2027).dados.padraoCub, "GI");
  // sem indicação: nada é adivinhado; um "GI" ou "PIS" solto não conta
  r = analisarProcesso("1500-2027", [pdf("h.pdf", HABITE + "\nPIS do responsável: 123.45678.90-1")], EM_2027);
  assert.equal(r.dados.padraoCub, undefined);
  // dois projetos diferentes: alerta
  r = analisarProcesso("1500-2027", [pdf("h.pdf", HABITE + "\nR1-N\nR8-N")], EM_2027);
  assert.equal(r.dados.padraoCub, undefined);
  assert.ok(r.alertas.some(a => /mais de um projeto-padrão do CUB \(R1-N, R8-N\)/.test(a)));
});

test("CUB: dicas de galpão e lojas; até 2026 continuam as dicas de faixa", () => {
  const galpao = HABITE.replace("RESIDENCIAL", "DE GALPÃO");
  let r = analisarProcesso("1500-2027", [pdf("h.pdf", galpao)], EM_2027);
  assert.ok(r.avisos.some(a => /menciona “GALPÃO”: confira o projeto-padrão do CUB \(ex\.: GI/.test(a)), r.avisos.join(" | "));
  assert.ok(!r.alertas.some(a => /faixa/.test(a)));
  r = analisarProcesso("1500-2027", [pdf("h.pdf", galpao + "\nProjeto-padrão: R1-N")], EM_2027);
  assert.ok(r.alertas.some(a => /mas o projeto-padrão indicado é R1-N/.test(a)));
  r = analisarProcesso("1500-2026", [pdf("h.pdf", galpao)], { hoje: "2026-12-01" });
  assert.ok(r.alertas.some(a => /A faixa ficou automática pela área/.test(a)));
  assert.equal(r.dados.padraoCub, undefined);
});
