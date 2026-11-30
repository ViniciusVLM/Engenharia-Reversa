// Ilustrações do Alicerce, desenhadas à mão em SVG, no estilo de impressão em risografia:
// duas tintas que se sobrepõem (multiply), meio-tom em pontos e contorno levemente
// fora de registro. As cores vêm do módulo ativo (--cor e --cor-2), então o mesmo
// desenho muda de cor conforme a página.

let sequencia = 0;

const defs = (id) => `
  <defs>
    <pattern id="${id}-p" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(18)"><circle cx="3" cy="3" r="1.35" class="pt"/></pattern>
    <pattern id="${id}-q" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)"><circle cx="2.5" cy="2.5" r="1.05" class="pt2"/></pattern>
    <pattern id="${id}-l" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2.2" height="6" class="pt2"/></pattern>
  </defs>`;

// Convenções: .a = tinta 1 · .b = tinta 2 · .p = papel · .t = tinta preta
// .l = traço preto · grupo .reg = contorno deslocado (fora de registro)
const DESENHOS = {
  // Início: a obra do alicerce — blocos sendo empilhados por um guindaste
  painel: (id) => `
    <circle class="b" cx="196" cy="42" r="22"/>
    <circle cx="196" cy="42" r="22" fill="url(#${id}-q)"/>
    <rect class="a" x="44" y="112" width="50" height="22"/>
    <rect class="a" x="98" y="112" width="50" height="22"/>
    <rect class="a" x="152" y="112" width="50" height="22"/>
    <rect class="b" x="71" y="88" width="50" height="22"/>
    <rect x="125" y="88" width="50" height="22" fill="url(#${id}-p)"/>
    <rect class="a" x="100" y="50" width="46" height="18"/>
    <g class="reg">
      <path class="l" d="M18 135 H226"/>
      <path class="l" d="M30 135 V22 H178 M30 22 L14 22 L14 30 M30 22 L42 34 L54 22 L66 34 L78 22 L90 34 L102 22 L114 34 L126 22 L138 34 L150 22 L162 34 L174 22"/>
      <path class="l" d="M123 22 V50"/>
      <rect class="l" x="100" y="50" width="46" height="18"/>
      <rect class="l" x="44" y="112" width="50" height="22"/><rect class="l" x="98" y="112" width="50" height="22"/><rect class="l" x="152" y="112" width="50" height="22"/>
      <rect class="l" x="71" y="88" width="50" height="22"/><rect class="l" x="125" y="88" width="50" height="22"/>
    </g>`,

  // Processos: quadro com colunas e um card mudando de fase
  processos: (id) => `
    <rect class="a" x="34" y="40" width="48" height="18" rx="3"/>
    <rect x="34" y="62" width="48" height="18" rx="3" fill="url(#${id}-p)"/>
    <rect class="b" x="96" y="40" width="48" height="18" rx="3"/>
    <rect class="a" x="158" y="40" width="48" height="18" rx="3"/>
    <rect class="b" x="158" y="62" width="48" height="18" rx="3"/>
    <rect x="158" y="84" width="48" height="18" rx="3" fill="url(#${id}-q)"/>
    <g transform="rotate(-9 92 104)"><rect class="a" x="68" y="94" width="48" height="18" rx="3"/></g>
    <g class="reg">
      <rect class="l" x="30" y="26" width="56" height="110" rx="6"/>
      <rect class="l" x="92" y="26" width="56" height="110" rx="6"/>
      <rect class="l" x="154" y="26" width="56" height="110" rx="6"/>
      <g transform="rotate(-9 92 104)"><rect class="l" x="68" y="94" width="48" height="18" rx="3"/></g>
      <path class="l" d="M58 146 C 96 160, 148 160, 178 142"/>
      <path class="l" d="M168 140 L179 141 L174 151"/>
      <path class="l" d="M40 32 h14 M102 32 h14 M164 32 h14"/>
    </g>`,

  // Compras: caixas empilhadas e etiqueta de preço
  compras: (id) => `
    <rect class="a" x="50" y="74" width="76" height="60"/>
    <rect class="b" x="126" y="92" width="60" height="42"/>
    <rect x="74" y="36" width="48" height="38" fill="url(#${id}-p)"/>
    <path class="a" d="M184 30 H206 L218 42 L206 54 H184 Z"/>
    <g class="reg">
      <path class="l" d="M30 134 H214"/>
      <rect class="l" x="50" y="74" width="76" height="60"/><path class="l" d="M88 74 V96 M50 86 H126"/>
      <rect class="l" x="126" y="92" width="60" height="42"/><path class="l" d="M156 92 V110"/>
      <rect class="l" x="74" y="36" width="48" height="38"/><path class="l" d="M98 36 V50"/>
      <path class="l" d="M184 30 H206 L218 42 L206 54 H184 Z"/><circle class="l" cx="191" cy="42" r="3"/>
      <path class="l" d="M188 42 C 176 50, 176 72, 186 92"/>
    </g>`,

  // Financeiro: moedas empilhadas e barras subindo
  financeiro: (id) => `
    <rect class="b" x="122" y="98" width="18" height="38"/>
    <rect class="a" x="146" y="78" width="18" height="58"/>
    <rect x="170" y="52" width="18" height="84" fill="url(#${id}-p)"/>
    <ellipse class="a" cx="70" cy="128" rx="30" ry="8"/>
    <ellipse class="a" cx="70" cy="118" rx="30" ry="8"/>
    <ellipse class="b" cx="70" cy="108" rx="30" ry="8"/>
    <ellipse class="a" cx="70" cy="98" rx="30" ry="8"/>
    <circle class="b" cx="94" cy="56" r="20"/>
    <circle cx="94" cy="56" r="20" fill="url(#${id}-p)"/>
    <g class="reg">
      <path class="l" d="M24 136 H214"/>
      <path class="l" d="M40 128 V98 M100 128 V98"/>
      <ellipse class="l" cx="70" cy="128" rx="30" ry="8"/><ellipse class="l" cx="70" cy="98" rx="30" ry="8"/>
      <circle class="l" cx="94" cy="56" r="20"/><circle class="l" cx="94" cy="56" r="13"/>
      <rect class="l" x="122" y="98" width="18" height="38"/><rect class="l" x="146" y="78" width="18" height="58"/><rect class="l" x="170" y="52" width="18" height="84"/>
      <path class="l" d="M118 84 L144 66 L166 46 L198 28"/><path class="l" d="M186 27 L199 27 L196 40"/>
    </g>
    <text class="tt" x="94" y="61" text-anchor="middle">R$</text>`,

  // Fiscal: nota com picote e carimbo
  fiscal: (id) => `
    <path class="a" d="M82 30 H162 V138 l-8 8 -8 -8 -8 8 -8 -8 -8 8 -8 -8 -8 8 -8 -8 -8 8 -8 -8 Z"/>
    <path class="p" d="M70 20 H150 V128 l-8 8 -8 -8 -8 8 -8 -8 -8 8 -8 -8 -8 8 -8 -8 -8 8 -8 -8 Z"/>
    <rect x="82" y="88" width="56" height="22" fill="url(#${id}-q)"/>
    <circle class="b-traco" cx="176" cy="104" r="26"/>
    <g class="reg">
      <path class="l" d="M70 20 H150 V128 l-8 8 -8 -8 -8 8 -8 -8 -8 8 -8 -8 -8 8 -8 -8 -8 8 -8 -8 Z"/>
      <path class="l" d="M82 38 H138 M82 52 H124 M82 66 H138 M82 78 H112"/>
      <rect class="l" x="82" y="88" width="56" height="22"/>
      <path class="l" d="M164 104 L173 113 L190 94"/>
    </g>`,

  // RH: equipe, com o jovem aprendiz de capelo
  rh: (id) => `
    <path class="b" d="M50 134 C 50 106, 98 106, 98 134 Z"/>
    <circle class="b" cx="74" cy="78" r="14"/>
    <path d="M142 134 C 142 106, 190 106, 190 134 Z" fill="url(#${id}-p)"/>
    <circle cx="166" cy="78" r="14" fill="url(#${id}-p)"/>
    <path class="a" d="M90 134 C 90 98, 150 98, 150 134 Z"/>
    <circle class="a" cx="120" cy="62" r="17"/>
    <path class="t" d="M56 60 L74 52 L92 60 L74 68 Z"/>
    <g class="reg">
      <path class="l" d="M30 134 H210"/>
      <path class="l" d="M50 134 C 50 106, 98 106, 98 134"/><circle class="l" cx="74" cy="78" r="14"/>
      <path class="l" d="M142 134 C 142 106, 190 106, 190 134"/><circle class="l" cx="166" cy="78" r="14"/>
      <path class="l" d="M90 134 C 90 98, 150 98, 150 134"/><circle class="l" cx="120" cy="62" r="17"/>
      <path class="l" d="M92 60 V72"/>
    </g>`,

  // Gerencial: pizza, barras e lupa
  gerencial: (id) => `
    <circle class="a" cx="84" cy="84" r="42"/>
    <path class="b" d="M84 84 L84 42 A42 42 0 0 1 124 96 Z"/>
    <rect class="b" x="150" y="108" width="14" height="28"/>
    <rect class="a" x="170" y="94" width="14" height="42"/>
    <rect x="190" y="78" width="14" height="58" fill="url(#${id}-p)"/>
    <circle cx="162" cy="58" r="22" fill="url(#${id}-q)"/>
    <g class="reg">
      <circle class="l" cx="84" cy="84" r="42"/><path class="l" d="M84 84 L84 42 M84 84 L124 96"/>
      <circle class="l" cx="162" cy="58" r="22"/><path class="l l-grossa" d="M178 74 L196 92"/>
      <path class="l" d="M140 136 H214"/>
    </g>`,

  // Cadastros: pasta com fichas
  cadastros: (id) => `
    <path class="b" d="M50 48 H96 L106 58 H190 V132 H50 Z"/>
    <g transform="rotate(-5 120 70)"><rect class="p" x="66" y="36" width="108" height="70"/><rect x="78" y="74" width="40" height="18" fill="url(#${id}-q)"/></g>
    <path class="a" d="M42 72 H198 L190 136 H50 Z"/>
    <g class="reg">
      <path class="l" d="M50 48 H96 L106 58 H190 V72"/>
      <g transform="rotate(-5 120 70)"><rect class="l" x="66" y="36" width="108" height="70"/><path class="l" d="M78 50 H160 M78 62 H140"/></g>
      <path class="l" d="M42 72 H198 L190 136 H50 Z"/><path class="l" d="M106 96 H134"/>
    </g>`,

  // Ajustes: controles deslizantes
  ajustes: (id) => `
    <rect class="a" x="48" y="44" width="104" height="10" rx="5"/>
    <rect class="b" x="48" y="77" width="44" height="10" rx="5"/>
    <rect x="48" y="110" width="124" height="10" rx="5" fill="url(#${id}-p)"/>
    <circle class="b" cx="152" cy="49" r="13"/>
    <circle class="a" cx="92" cy="82" r="13"/>
    <circle class="b" cx="172" cy="115" r="13"/>
    <g class="reg">
      <path class="l" d="M48 49 H196 M48 82 H196 M48 115 H196"/>
      <circle class="l" cx="152" cy="49" r="13"/><circle class="l" cx="92" cy="82" r="13"/><circle class="l" cx="172" cy="115" r="13"/>
    </g>`,

  // Estado vazio: bandeja vazia com um broto
  vazio: (id) => `
    <path class="b" d="M60 104 L80 76 H160 L180 104 V132 H60 Z"/>
    <path d="M60 104 H96 C 98 116, 142 116, 144 104 H180 V132 H60 Z" fill="url(#${id}-p)"/>
    <path class="a" d="M120 70 C 106 62, 100 48, 104 38 C 116 42, 122 54, 120 70 Z"/>
    <path class="a" d="M121 66 C 128 52, 140 48, 148 50 C 146 62, 134 68, 121 66 Z"/>
    <g class="reg">
      <path class="l" d="M60 104 L80 76 H160 L180 104 V132 H60 Z"/>
      <path class="l" d="M60 104 H96 C 98 116, 142 116, 144 104 H180"/>
      <path class="l" d="M120 92 V58"/>
    </g>`,

  // Login: a cidade sobre o alicerce
  login: (id) => `
    <circle class="b" cx="182" cy="40" r="24"/>
    <rect class="a" x="56" y="44" width="44" height="76"/>
    <rect class="b" x="104" y="66" width="40" height="54"/>
    <rect x="148" y="84" width="38" height="36" fill="url(#${id}-p)"/>
    <rect class="t" x="40" y="120" width="160" height="6"/>
    <rect x="40" y="126" width="160" height="14" fill="url(#${id}-l)"/>
    <g class="reg">
      <rect class="l" x="56" y="44" width="44" height="76"/>
      <path class="l" d="M66 56 h8 M82 56 h8 M66 70 h8 M82 70 h8 M66 84 h8 M82 84 h8 M66 98 h8 M82 98 h8"/>
      <rect class="l" x="104" y="66" width="40" height="54"/><path class="l" d="M114 78 h20 M114 92 h20"/>
      <rect class="l" x="148" y="84" width="38" height="36"/><path class="l" d="M162 120 V104 H172 V120"/>
      <rect class="l" x="40" y="126" width="160" height="14"/>
      <path class="l" d="M24 140 H216"/>
    </g>`,
};

/**
 * Cria o SVG de uma ilustração. Usa as cores do módulo ativo, ou as passadas
 * em `cores` (ex.: { cor: 'var(--r-verde)', cor2: 'var(--r-mostarda)' }).
 */
export function ilustracao(nome, { classe = '', cores } = {}) {
  const id = `ilu${++sequencia}`;
  const desenho = (DESENHOS[nome] ?? DESENHOS.vazio)(id);
  const molde = document.createElement('template');
  molde.innerHTML = `<svg class="ilu ${classe}" viewBox="0 0 240 160" aria-hidden="true" focusable="false">${defs(id)}${desenho}</svg>`;
  const svg = molde.content.firstElementChild;
  if (cores?.cor) svg.style.setProperty('--cor', cores.cor);
  if (cores?.cor2) svg.style.setProperty('--cor-2', cores.cor2);
  return svg;
}

export const ILUSTRACOES = Object.keys(DESENHOS);
