import { crc32, deflateSync } from "node:zlib";

type Cor = readonly [number, number, number];
type Retangulo = { x: number; y: number; largura: number; altura: number; cor: Cor };

const ASSINATURA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function bloco(tipo: string, dados: Buffer): Buffer {
  const corpo = Buffer.concat([Buffer.from(tipo, "latin1"), dados]);
  const [tamanho, soma] = [Buffer.alloc(4), Buffer.alloc(4)];
  tamanho.writeUInt32BE(dados.length);
  soma.writeUInt32BE(crc32(corpo));
  return Buffer.concat([tamanho, corpo, soma]);
}

function png(largura: number, altura: number, formas: readonly Retangulo[]): Buffer {
  const linha = 1 + largura * 3;
  const pontos = Buffer.alloc(linha * altura);
  for (const { x, y, largura: l, altura: a, cor } of formas) {
    for (let py = y; py < y + a; py++) {
      for (let px = x; px < x + l; px++) pontos.set(cor, py * linha + 1 + px * 3);
    }
  }
  const cabecalho = Buffer.alloc(13);
  cabecalho.writeUInt32BE(largura, 0);
  cabecalho.writeUInt32BE(altura, 4);
  cabecalho.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    ASSINATURA,
    bloco("IHDR", cabecalho),
    bloco("IDAT", deflateSync(pontos)),
    bloco("IEND", Buffer.alloc(0)),
  ]);
}

const FUNDO: Cor = [243, 244, 246];
const BRANCO: Cor = [255, 255, 255];
const CINZA: Cor = [209, 213, 219];
const TEXTO: Cor = [75, 85, 99];

export function telaDoBalcao(saldo: Cor): Buffer {
  const [largura, altura] = [1200, 760];
  const linhas = Array.from({ length: 5 }, (_, n) => 170 + n * 96);
  return png(largura, altura, [
    { x: 0, y: 0, largura, altura, cor: FUNDO },
    { x: 0, y: 0, largura, altura: 72, cor: BRANCO },
    { x: 40, y: 28, largura: 220, altura: 16, cor: TEXTO },
    { x: 40, y: 112, largura: 740, altura: 560, cor: BRANCO },
    { x: 820, y: 112, largura: 340, altura: 560, cor: BRANCO },
    ...linhas.flatMap((y): Retangulo[] => [
      { x: 72, y: y - 18, largura: 52, altura: 52, cor: CINZA },
      { x: 148, y, largura: 260, altura: 14, cor: TEXTO },
      { x: 500, y, largura: 80, altura: 14, cor: CINZA },
      { x: 620, y: y - 8, largura: 120, altura: 30, cor: saldo },
    ]),
    { x: 852, y: 152, largura: 180, altura: 14, cor: TEXTO },
    { x: 852, y: 592, largura: 276, altura: 48, cor: [79, 70, 229] },
  ]);
}

export function pdfDeUmaPagina(texto: string): Buffer {
  const conteudo = `BT /F1 18 Tf 72 720 Td (${texto}) Tj ET`;
  const objetos = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let arquivo = "%PDF-1.4\n";
  const posicoes = objetos.map((objeto, n) => {
    const posicao = arquivo.length;
    arquivo += `${n + 1} 0 obj\n${objeto}\nendobj\n`;
    return String(posicao).padStart(10, "0");
  });
  const indice = arquivo.length;
  arquivo += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  arquivo += posicoes.map((posicao) => `${posicao} 00000 n \n`).join("");
  arquivo += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${indice}\n%%EOF\n`;
  return Buffer.from(arquivo, "latin1");
}
