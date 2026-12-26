// 生成 19 件武器的扁平化矢量预览图（SVG 线面风格，非写实渲染）
import fs from 'node:fs';

const DEFS = `<defs>
  <linearGradient id="steel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef3f9"/><stop offset="1" stop-color="#8d9cb0"/></linearGradient>
  <linearGradient id="blade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#9fb0c4"/></linearGradient>
  <linearGradient id="dark" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3d4a5c"/><stop offset="1" stop-color="#1a212b"/></linearGradient>
  <linearGradient id="mid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a6b81"/><stop offset="1" stop-color="#2a3441"/></linearGradient>
  <linearGradient id="wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c98552"/><stop offset="1" stop-color="#7c4523"/></linearGradient>
  <linearGradient id="olive" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a9a63"/><stop offset="1" stop-color="#4a5734"/></linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd591"/><stop offset="1" stop-color="#d58a2c"/></linearGradient>
  <linearGradient id="orange" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff9d3c"/><stop offset="1" stop-color="#ffc978"/></linearGradient>
</defs>`;

const wrap = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 320" width="640" height="320">
${DEFS}
<ellipse cx="320" cy="276" rx="238" ry="12" fill="#000" opacity="0.30"/>
${body}
</svg>
`;

const art = {
  // ===== 突击步枪 =====
  rifle: `
  <path d="M52 146 L120 132 L152 132 L152 186 L88 200 L60 186 Z" fill="url(#dark)"/>
  <rect x="42" y="140" width="16" height="64" rx="5" fill="url(#mid)"/>
  <rect x="146" y="118" width="218" height="52" rx="9" fill="url(#mid)"/>
  <rect x="168" y="106" width="176" height="14" rx="5" fill="url(#dark)"/>
  <rect x="352" y="116" width="120" height="44" rx="9" fill="url(#dark)"/>
  <rect x="370" y="130" width="22" height="8" rx="4" fill="#0d1218"/>
  <rect x="400" y="130" width="22" height="8" rx="4" fill="#0d1218"/>
  <rect x="430" y="130" width="22" height="8" rx="4" fill="#0d1218"/>
  <rect x="468" y="132" width="112" height="12" rx="4" fill="url(#steel)"/>
  <rect x="572" y="124" width="32" height="28" rx="6" fill="url(#dark)"/>
  <rect x="580" y="132" width="14" height="5" rx="2" fill="#0d1218"/>
  <path d="M510 132 L512 104 L524 104 L524 132 Z" fill="url(#dark)"/>
  <rect x="292" y="90" width="54" height="20" rx="5" fill="url(#dark)"/>
  <path d="M238 168 L288 168 L302 252 Q304 262 294 262 L270 262 Q260 262 258 252 Z" fill="url(#dark)"/>
  <path d="M262 178 L286 178 L296 244" stroke="#55657a" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M200 168 Q206 196 236 192" stroke="#47566a" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M156 168 L198 168 L184 234 Q180 246 166 242 L150 236 Z" fill="url(#dark)"/>
  <rect x="164" y="132" width="86" height="8" rx="4" fill="url(#orange)"/>`,

  ak47: `
  <path d="M46 176 L118 140 L162 132 L162 180 L98 210 L58 204 Z" fill="url(#wood)"/>
  <rect x="152" y="118" width="232" height="50" rx="7" fill="url(#mid)"/>
  <path d="M160 118 L374 118 L362 102 L178 102 Z" fill="url(#dark)"/>
  <rect x="382" y="118" width="106" height="38" rx="11" fill="url(#wood)"/>
  <rect x="382" y="98" width="122" height="14" rx="6" fill="url(#dark)"/>
  <rect x="486" y="132" width="102" height="12" rx="4" fill="url(#steel)"/>
  <path d="M544 132 L546 94 L558 94 L558 132 Z" fill="url(#dark)"/>
  <rect x="580" y="124" width="24" height="26" rx="4" fill="url(#dark)"/>
  <path d="M250 166 L304 166 L330 216 Q342 242 324 264 L282 264 Q272 244 262 214 Z" fill="url(#dark)"/>
  <path d="M272 180 Q284 220 300 250" stroke="#55657a" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M208 168 Q214 196 244 192" stroke="#47566a" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M172 166 L214 166 L200 238 Q196 250 180 246 L164 240 Z" fill="url(#wood)"/>
  <path d="M336 126 L368 126 L356 140 L344 140 Z" fill="url(#orange)"/>`,

  m4a1: `
  <path d="M58 146 L150 134 L150 184 L96 200 L64 186 Z" fill="url(#dark)"/>
  <rect x="142" y="140" width="44" height="20" rx="5" fill="url(#mid)"/>
  <rect x="176" y="118" width="190" height="50" rx="9" fill="url(#mid)"/>
  <path d="M194 118 L204 92 L270 92 L280 118 Z" fill="none" stroke="#3d4a5c" stroke-width="11" stroke-linejoin="round"/>
  <rect x="362" y="118" width="112" height="40" rx="9" fill="url(#dark)"/>
  <rect x="378" y="130" width="20" height="8" rx="4" fill="#0d1218"/>
  <rect x="406" y="130" width="20" height="8" rx="4" fill="#0d1218"/>
  <rect x="434" y="130" width="20" height="8" rx="4" fill="#0d1218"/>
  <rect x="470" y="132" width="72" height="12" rx="4" fill="url(#steel)"/>
  <rect x="532" y="116" width="94" height="40" rx="15" fill="url(#mid)"/>
  <rect x="544" y="124" width="68" height="5" rx="2" fill="#1a212b"/>
  <rect x="544" y="136" width="68" height="5" rx="2" fill="#1a212b"/>
  <rect x="612" y="122" width="14" height="28" rx="5" fill="url(#dark)"/>
  <path d="M258 168 L300 168 L294 254 L254 254 Z" fill="url(#dark)"/>
  <path d="M266 180 L288 180 L284 244" stroke="#55657a" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M212 168 Q218 196 246 192" stroke="#47566a" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M186 168 L228 168 L214 236 Q210 248 196 244 L180 238 Z" fill="url(#dark)"/>
  <rect x="66" y="142" width="56" height="8" rx="4" fill="url(#orange)"/>`,

  m4a4: `
  <path d="M58 146 L150 134 L150 184 L96 200 L64 186 Z" fill="url(#dark)"/>
  <rect x="142" y="140" width="44" height="20" rx="5" fill="url(#mid)"/>
  <rect x="176" y="118" width="190" height="50" rx="9" fill="url(#mid)"/>
  <rect x="190" y="106" width="160" height="14" rx="5" fill="url(#dark)"/>
  <rect x="206" y="90" width="34" height="18" rx="4" fill="url(#dark)"/>
  <rect x="362" y="116" width="112" height="44" rx="9" fill="url(#dark)"/>
  <rect x="372" y="126" width="92" height="6" rx="3" fill="#55657a"/>
  <rect x="372" y="146" width="92" height="6" rx="3" fill="#55657a"/>
  <rect x="468" y="132" width="110" height="12" rx="4" fill="url(#steel)"/>
  <rect x="568" y="124" width="34" height="28" rx="6" fill="url(#dark)"/>
  <rect x="576" y="132" width="16" height="5" rx="2" fill="#0d1218"/>
  <path d="M506 132 L510 104 L522 104 L524 132 Z" fill="url(#dark)"/>
  <path d="M258 168 L300 168 L294 254 L254 254 Z" fill="url(#dark)"/>
  <path d="M266 180 L288 180 L284 244" stroke="#55657a" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M212 168 Q218 196 246 192" stroke="#47566a" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M186 168 L228 168 L214 236 Q210 248 196 244 L180 238 Z" fill="url(#dark)"/>
  <rect x="66" y="142" width="56" height="8" rx="4" fill="url(#orange)"/>`,

  // ===== 冲锋枪 =====
  smg: `
  <path d="M78 128 L198 128 M78 128 L78 192 L198 192 M198 150 L198 170" stroke="#55657a" stroke-width="11" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="66" y="118" width="16" height="84" rx="6" fill="url(#dark)"/>
  <rect x="198" y="114" width="222" height="58" rx="11" fill="url(#mid)"/>
  <rect x="248" y="100" width="132" height="16" rx="5" fill="url(#dark)"/>
  <rect x="292" y="82" width="56" height="20" rx="6" fill="url(#dark)"/>
  <rect x="438" y="112" width="152" height="48" rx="16" fill="url(#dark)"/>
  <rect x="454" y="122" width="118" height="6" rx="3" fill="#55657a"/>
  <rect x="454" y="136" width="118" height="6" rx="3" fill="#55657a"/>
  <rect x="578" y="118" width="14" height="36" rx="5" fill="url(#mid)"/>
  <rect x="290" y="170" width="36" height="104" rx="7" fill="url(#dark)"/>
  <path d="M298 182 L318 182 L318 260" stroke="#55657a" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M226 170 L266 170 L250 240 Q246 252 230 248 L216 242 Z" fill="url(#dark)"/>
  <rect x="396" y="170" width="28" height="54" rx="9" fill="url(#dark)"/>
  <path d="M268 172 Q276 200 304 194" stroke="#47566a" stroke-width="7" fill="none" stroke-linecap="round"/>
  <rect x="210" y="126" width="70" height="8" rx="4" fill="url(#orange)"/>`,

  mac10: `
  <path d="M232 128 L118 128 L118 188 L232 188" stroke="#55657a" stroke-width="11" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
  <rect x="104" y="120" width="16" height="76" rx="6" fill="url(#dark)"/>
  <rect x="228" y="110" width="174" height="86" rx="10" fill="url(#mid)"/>
  <rect x="252" y="90" width="40" height="24" rx="7" fill="url(#dark)"/>
  <rect x="400" y="136" width="48" height="16" fill="url(#steel)"/>
  <rect x="444" y="126" width="24" height="34" rx="5" fill="url(#dark)"/>
  <path d="M306 110 Q326 82 368 96" stroke="#55657a" stroke-width="9" fill="none" stroke-linecap="round"/>
  <rect x="300" y="194" width="42" height="86" rx="7" fill="url(#dark)"/>
  <path d="M308 206 L330 206 L330 266" stroke="#55657a" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M252 196 Q258 224 288 220" stroke="#47566a" stroke-width="7" fill="none" stroke-linecap="round"/>
  <rect x="240" y="122" width="76" height="8" rx="4" fill="url(#orange)"/>
  <rect x="240" y="164" width="150" height="6" rx="3" fill="#1a212b"/>`,

  mp9: `
  <path d="M222 132 L130 132 L130 170 L222 170" stroke="#55657a" stroke-width="11" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
  <rect x="114" y="122" width="16" height="58" rx="6" fill="url(#dark)"/>
  <rect x="218" y="116" width="204" height="58" rx="11" fill="url(#mid)"/>
  <rect x="250" y="102" width="140" height="16" rx="5" fill="url(#dark)"/>
  <rect x="296" y="84" width="58" height="20" rx="6" fill="url(#dark)"/>
  <rect x="420" y="134" width="46" height="14" fill="url(#steel)"/>
  <rect x="460" y="124" width="22" height="32" rx="5" fill="url(#dark)"/>
  <path d="M282 174 L324 174 L316 256 Q314 264 304 264 L290 264 Q282 262 282 252 Z" fill="url(#dark)"/>
  <path d="M292 184 L310 184 L306 252" stroke="#55657a" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M372 172 L404 172 L388 226 Q384 236 372 232 L360 228 Z" fill="url(#dark)"/>
  <path d="M254 172 Q262 198 290 194" stroke="#47566a" stroke-width="7" fill="none" stroke-linecap="round"/>
  <rect x="228" y="128" width="72" height="8" rx="4" fill="url(#orange)"/>`,

  // ===== 手枪 =====
  pistol: `
  <rect x="200" y="108" width="252" height="48" rx="9" fill="url(#mid)"/>
  <rect x="448" y="120" width="20" height="20" rx="3" fill="url(#steel)"/>
  <rect x="212" y="118" width="8" height="28" rx="3" fill="#1a212b"/>
  <rect x="226" y="118" width="8" height="28" rx="3" fill="#1a212b"/>
  <rect x="240" y="118" width="8" height="28" rx="3" fill="#1a212b"/>
  <rect x="212" y="98" width="26" height="12" rx="3" fill="url(#dark)"/>
  <rect x="426" y="98" width="14" height="12" rx="3" fill="url(#dark)"/>
  <rect x="200" y="154" width="238" height="24" rx="7" fill="url(#dark)"/>
  <path d="M214 174 L282 174 L262 268 Q258 280 242 276 L216 268 Z" fill="url(#dark)"/>
  <path d="M230 186 L258 186 L246 258" stroke="#55657a" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M286 176 Q294 206 324 200" stroke="#47566a" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M298 178 L306 192" stroke="#ff9d3c" stroke-width="6" stroke-linecap="round"/>
  <rect x="206" y="116" width="86" height="8" rx="4" fill="url(#orange)"/>`,

  usp: `
  <rect x="190" y="108" width="220" height="48" rx="9" fill="url(#mid)"/>
  <rect x="208" y="118" width="8" height="28" rx="3" fill="#1a212b"/>
  <rect x="222" y="118" width="8" height="28" rx="3" fill="#1a212b"/>
  <rect x="236" y="118" width="8" height="28" rx="3" fill="#1a212b"/>
  <rect x="200" y="98" width="26" height="12" rx="3" fill="url(#dark)"/>
  <rect x="396" y="98" width="14" height="12" rx="3" fill="url(#dark)"/>
  <rect x="398" y="112" width="16" height="34" fill="url(#steel)"/>
  <rect x="406" y="106" width="158" height="44" rx="15" fill="url(#dark)"/>
  <rect x="420" y="116" width="130" height="6" rx="3" fill="#55657a"/>
  <rect x="420" y="132" width="130" height="6" rx="3" fill="#55657a"/>
  <rect x="554" y="112" width="14" height="32" rx="5" fill="url(#mid)"/>
  <rect x="190" y="154" width="206" height="24" rx="7" fill="url(#dark)"/>
  <path d="M204 174 L270 174 L250 268 Q246 280 230 276 L206 268 Z" fill="url(#dark)"/>
  <path d="M220 186 L246 186 L234 258" stroke="#55657a" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M276 176 Q284 206 314 200" stroke="#47566a" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M288 178 L296 192" stroke="#ff9d3c" stroke-width="6" stroke-linecap="round"/>
  <rect x="196" y="116" width="70" height="8" rx="4" fill="url(#orange)"/>`,

  deagle: `
  <rect x="180" y="100" width="272" height="54" rx="11" fill="url(#steel)"/>
  <rect x="444" y="96" width="54" height="60" rx="8" fill="url(#mid)"/>
  <rect x="482" y="114" width="12" height="24" rx="3" fill="#0d1218"/>
  <rect x="192" y="112" width="10" height="32" rx="3" fill="#55657a"/>
  <rect x="208" y="112" width="10" height="32" rx="3" fill="#55657a"/>
  <rect x="224" y="112" width="10" height="32" rx="3" fill="#55657a"/>
  <rect x="194" y="88" width="30" height="14" rx="4" fill="url(#dark)"/>
  <rect x="440" y="88" width="16" height="14" rx="4" fill="url(#dark)"/>
  <rect x="180" y="150" width="262" height="26" rx="8" fill="url(#dark)"/>
  <path d="M196 174 L276 174 L254 278 Q250 290 232 286 L200 276 Z" fill="url(#dark)"/>
  <path d="M214 188 L250 188 L238 266" stroke="#d58a2c" stroke-width="6" fill="none" stroke-linecap="round"/>
  <path d="M282 176 Q292 208 324 202" stroke="#47566a" stroke-width="8" fill="none" stroke-linecap="round"/>
  <path d="M296 178 L304 194" stroke="#ffb347" stroke-width="7" stroke-linecap="round"/>
  <rect x="188" y="112" width="110" height="9" rx="4" fill="url(#gold)"/>
  <rect x="430" y="152" width="12" height="10" rx="3" fill="url(#gold)"/>`,

  // ===== 狙击枪 =====
  awp: `
  <path d="M40 184 L70 136 L172 130 L198 150 L198 192 L122 206 L58 204 Z" fill="url(#olive)"/>
  <ellipse cx="126" cy="168" rx="24" ry="12" fill="#0d1218"/>
  <rect x="192" y="114" width="214" height="52" rx="9" fill="url(#mid)"/>
  <rect x="196" y="64" width="42" height="38" rx="10" fill="url(#dark)"/>
  <rect x="228" y="70" width="168" height="26" rx="10" fill="url(#dark)"/>
  <path d="M392 60 L436 50 L436 112 L392 102 Z" fill="url(#dark)"/>
  <rect x="430" y="58" width="9" height="46" rx="3" fill="url(#orange)"/>
  <rect x="268" y="94" width="16" height="24" rx="3" fill="url(#mid)"/>
  <rect x="348" y="94" width="16" height="24" rx="3" fill="url(#mid)"/>
  <rect x="386" y="138" width="100" height="34" rx="11" fill="url(#olive)"/>
  <rect x="398" y="128" width="200" height="14" rx="4" fill="url(#steel)"/>
  <rect x="590" y="122" width="24" height="26" rx="4" fill="url(#dark)"/>
  <rect x="278" y="164" width="54" height="34" rx="6" fill="url(#dark)"/>
  <path d="M352 128 L374 152" stroke="#cfd8e3" stroke-width="8" stroke-linecap="round"/>
  <circle cx="378" cy="156" r="8" fill="url(#dark)"/>
  <path d="M474 162 L444 240 M474 162 L504 240" stroke="#55657a" stroke-width="8" stroke-linecap="round"/>
  <rect x="176" y="124" width="60" height="8" rx="4" fill="url(#orange)"/>`,

  g3sg1: `
  <path d="M52 150 L96 134 L170 132 L170 188 L110 204 L64 192 Z" fill="url(#dark)"/>
  <rect x="164" y="114" width="242" height="54" rx="9" fill="url(#mid)"/>
  <rect x="204" y="66" width="34" height="38" rx="10" fill="url(#dark)"/>
  <rect x="232" y="72" width="152" height="26" rx="10" fill="url(#dark)"/>
  <path d="M384 64 L420 54 L420 112 L384 102 Z" fill="url(#dark)"/>
  <rect x="414" y="60" width="9" height="46" rx="3" fill="url(#orange)"/>
  <rect x="272" y="94" width="16" height="22" rx="3" fill="url(#mid)"/>
  <rect x="344" y="94" width="16" height="22" rx="3" fill="url(#mid)"/>
  <rect x="402" y="118" width="104" height="42" rx="9" fill="url(#dark)"/>
  <rect x="418" y="130" width="22" height="8" rx="4" fill="#0d1218"/>
  <rect x="448" y="130" width="22" height="8" rx="4" fill="#0d1218"/>
  <rect x="478" y="130" width="22" height="8" rx="4" fill="#0d1218"/>
  <rect x="502" y="130" width="96" height="12" rx="4" fill="url(#steel)"/>
  <rect x="590" y="122" width="22" height="28" rx="4" fill="url(#dark)"/>
  <path d="M540 130 L542 102 L554 102 L554 130 Z" fill="url(#dark)"/>
  <rect x="278" y="168" width="44" height="92" rx="7" fill="url(#dark)"/>
  <path d="M288 180 L310 180 L310 250" stroke="#55657a" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M224 168 Q230 196 260 192" stroke="#47566a" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M176 168 L220 168 L206 238 Q202 250 188 246 L172 240 Z" fill="url(#dark)"/>
  <rect x="170" y="126" width="70" height="8" rx="4" fill="url(#orange)"/>`,

  ssg08: `
  <path d="M70 170 L120 138 L192 134 L192 186 L138 202 L90 194 Z" fill="url(#dark)"/>
  <ellipse cx="140" cy="168" rx="20" ry="10" fill="#0d1218"/>
  <rect x="188" y="116" width="198" height="48" rx="9" fill="url(#mid)"/>
  <rect x="228" y="72" width="32" height="36" rx="9" fill="url(#dark)"/>
  <rect x="254" y="78" width="138" height="22" rx="9" fill="url(#dark)"/>
  <path d="M388 70 L422 62 L422 112 L388 104 Z" fill="url(#dark)"/>
  <rect x="416" y="68" width="8" height="40" rx="3" fill="url(#orange)"/>
  <rect x="282" y="96" width="14" height="20" rx="3" fill="url(#mid)"/>
  <rect x="344" y="96" width="14" height="20" rx="3" fill="url(#mid)"/>
  <rect x="378" y="122" width="100" height="36" rx="9" fill="url(#dark)"/>
  <rect x="476" y="132" width="122" height="12" rx="4" fill="url(#steel)"/>
  <rect x="592" y="124" width="22" height="26" rx="4" fill="url(#dark)"/>
  <rect x="282" y="162" width="40" height="48" rx="6" fill="url(#dark)"/>
  <path d="M352 132 L372 152" stroke="#cfd8e3" stroke-width="7" stroke-linecap="round"/>
  <circle cx="376" cy="156" r="7" fill="url(#dark)"/>
  <path d="M236 164 Q242 190 270 186" stroke="#47566a" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M194 164 L234 164 L220 232 Q216 244 202 240 L188 234 Z" fill="url(#dark)"/>
  <rect x="192" y="126" width="62" height="8" rx="4" fill="url(#orange)"/>`,

  // ===== 近战武器（局部坐标系：握柄在左、刃在右，整体旋转摆放） =====
  knife: `
  <g transform="rotate(-17 320 160)">
    <rect x="88" y="146" width="182" height="30" rx="13" fill="url(#dark)"/>
    <rect x="120" y="146" width="9" height="30" fill="#0d1218"/>
    <rect x="144" y="146" width="9" height="30" fill="#0d1218"/>
    <rect x="168" y="146" width="9" height="30" fill="#0d1218"/>
    <rect x="192" y="146" width="9" height="30" fill="#0d1218"/>
    <circle cx="94" cy="161" r="14" fill="url(#mid)"/>
    <rect x="264" y="128" width="18" height="66" rx="6" fill="url(#orange)"/>
    <path d="M282 142 L500 132 L566 150 L510 176 L282 180 Z" fill="url(#blade)"/>
    <path d="M286 174 L508 170 L558 152" stroke="#7d8ea3" stroke-width="4" fill="none"/>
    <path d="M302 153 L466 146" stroke="#8fa0b5" stroke-width="5" stroke-linecap="round"/>
  </g>`,

  dagger: `
  <g transform="rotate(-17 320 160)">
    <rect x="112" y="148" width="160" height="24" rx="11" fill="url(#dark)"/>
    <rect x="136" y="148" width="8" height="24" fill="#0d1218"/>
    <rect x="158" y="148" width="8" height="24" fill="#0d1218"/>
    <rect x="180" y="148" width="8" height="24" fill="#0d1218"/>
    <rect x="202" y="148" width="8" height="24" fill="#0d1218"/>
    <circle cx="112" cy="160" r="13" fill="none" stroke="url(#mid)" stroke-width="8"/>
    <rect x="268" y="136" width="14" height="48" rx="5" fill="url(#orange)"/>
    <path d="M282 144 L470 136 L578 160 L470 184 L282 176 Z" fill="url(#blade)"/>
    <path d="M288 160 L556 160" stroke="#7d8ea3" stroke-width="4"/>
    <path d="M296 148 L440 142" stroke="#8fa0b5" stroke-width="4" stroke-linecap="round"/>
    <path d="M296 172 L440 178" stroke="#8fa0b5" stroke-width="4" stroke-linecap="round"/>
  </g>`,

  butterfly: `
  <g transform="rotate(-17 320 160)">
    <rect x="86" y="126" width="196" height="26" rx="12" fill="url(#dark)"/>
    <rect x="86" y="168" width="196" height="26" rx="12" fill="url(#dark)"/>
    <rect x="118" y="134" width="126" height="10" rx="5" fill="#0d1218"/>
    <rect x="118" y="176" width="126" height="10" rx="5" fill="#0d1218"/>
    <circle cx="272" cy="139" r="10" fill="url(#orange)"/>
    <circle cx="272" cy="181" r="10" fill="url(#orange)"/>
    <circle cx="108" cy="139" r="6" fill="url(#mid)"/>
    <circle cx="108" cy="181" r="6" fill="url(#mid)"/>
    <path d="M282 144 L432 138 L526 160 L432 182 L282 176 Z" fill="url(#blade)"/>
    <path d="M290 160 L508 160" stroke="#7d8ea3" stroke-width="4"/>
    <path d="M300 149 L420 144" stroke="#8fa0b5" stroke-width="4" stroke-linecap="round"/>
  </g>`,

  karambit: `
  <g transform="rotate(-14 320 160)">
    <circle cx="112" cy="160" r="34" fill="none" stroke="url(#dark)" stroke-width="18"/>
    <circle cx="112" cy="160" r="34" fill="none" stroke="#55657a" stroke-width="4" stroke-dasharray="18 24"/>
    <path d="M146 174 Q222 150 292 160 L296 188 Q222 184 154 204 Z" fill="url(#dark)"/>
    <path d="M176 178 L172 196 M206 170 L202 188 M236 165 L234 183" stroke="#55657a" stroke-width="5" stroke-linecap="round"/>
    <rect x="288" y="148" width="14" height="46" rx="5" fill="url(#orange)"/>
    <path d="M298 150 Q404 140 486 182 Q548 214 566 266 Q516 232 454 216 Q384 198 298 188 Z" fill="url(#blade)"/>
    <path d="M308 184 Q390 196 456 214 Q514 230 556 258" stroke="#7d8ea3" stroke-width="4" fill="none"/>
    <path d="M310 158 Q400 150 470 186" stroke="#8fa0b5" stroke-width="5" fill="none" stroke-linecap="round"/>
  </g>`,

  talon: `
  <g transform="rotate(-14 320 160)">
    <circle cx="106" cy="160" r="40" fill="none" stroke="url(#dark)" stroke-width="22"/>
    <circle cx="106" cy="160" r="40" fill="none" stroke="url(#gold)" stroke-width="5" stroke-dasharray="22 28"/>
    <path d="M144 172 Q224 144 298 158 L304 194 Q224 190 154 212 Z" fill="url(#dark)"/>
    <path d="M178 176 L172 198 M210 167 L204 189 M242 162 L238 184" stroke="url(#gold)" stroke-width="5" stroke-linecap="round"/>
    <path d="M294 142 L316 142 L316 200 L294 200 Z" fill="url(#gold)"/>
    <path d="M312 148 Q424 132 514 180 Q578 216 598 274 Q540 234 472 218 Q394 200 312 192 Z" fill="url(#blade)"/>
    <path d="M322 188 Q404 198 474 216 Q536 232 584 264" stroke="#7d8ea3" stroke-width="4" fill="none"/>
    <path d="M324 156 Q420 142 496 184" stroke="#8fa0b5" stroke-width="6" fill="none" stroke-linecap="round"/>
    <path d="M360 152 L372 146 M396 148 L408 142" stroke="#d58a2c" stroke-width="4" stroke-linecap="round"/>
  </g>`,

  katana: `
  <g transform="rotate(-15 320 160)">
    <rect x="56" y="147" width="158" height="30" rx="11" fill="url(#dark)"/>
    <path d="M84 147 L102 177 M116 147 L134 177 M148 147 L166 177 M180 147 L198 177" stroke="url(#gold)" stroke-width="5" stroke-linecap="round"/>
    <rect x="46" y="142" width="18" height="40" rx="6" fill="url(#gold)"/>
    <ellipse cx="226" cy="162" rx="13" ry="38" fill="url(#gold)"/>
    <path d="M240 146 Q424 132 608 104 L620 124 Q444 160 242 178 Z" fill="url(#blade)"/>
    <path d="M244 174 Q444 154 616 122" stroke="#7d8ea3" stroke-width="4" fill="none"/>
    <path d="M252 152 Q430 138 596 112" stroke="#ffffff" stroke-width="3" fill="none" opacity="0.7"/>
  </g>`,
};

const dir = 'public/assets/ui';
fs.mkdirSync(dir, { recursive: true });
let count = 0;
for (const [id, body] of Object.entries(art)) {
  fs.writeFileSync(`${dir}/weapon_${id}.svg`, wrap(body.trim()), 'utf8');
  count++;
}
console.log(`generated ${count} svg previews in ${dir}`);
