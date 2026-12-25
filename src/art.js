// Every dev and room is drawn here as SVG. Looks are picked from these lists, so nothing from a file reaches the markup.
const INK = '#1b1f3b';
const SKIN = ['#ffd9bd', '#f3bd92', '#c98a5e', '#8d5a3b'];
const HAIR = ['#2b2333', '#6b3f2a', '#d99a3d', '#b8442f', '#3f6fb5', '#7d4aa3'];
const TOPS = ['#e4572e', '#f2b134', '#2a9d8f', '#4a7bd0', '#d65a8c', '#7a9e3a', '#8a5fc4', '#c9743b', '#3a8fa8', '#d94f4f'];
const EXTRAS = ['none', 'glasses', 'headphones', 'beard'];
const WALLS = { producer: '#f0c987', design: '#a9d6b8', gameplay: '#9fc3ea', frontend: '#f4b8a2', uiux: '#e7b5d3',
  artist: '#f3dd92', sound: '#c3b4e6', backend: '#a7cfcf', devops: '#b4c0d4', qa: '#d3dd9c', spare: '#d9c4ae' };

const cap = 'M-23 60Q-26 33 0 32Q26 33 23 60Q17 47 5 47Q-12 49 -23 60Z';
const curls = [[-20, 50, 8], [-17, 39, 9], [-6, 32, 10], [7, 32, 10], [18, 39, 9], [21, 50, 8]];
const HAIRS = {
  short: c => ['', `<path d="${cap}" fill="${c}"/>`],
  bun: c => ['', `<circle cy="27" r="10" fill="${c}"/><path d="${cap}" fill="${c}"/>`],
  bob: c => [`<rect x="-28" y="36" width="56" height="44" rx="18" fill="${c}"/>`, `<path d="M-23 58Q-26 33 0 32Q26 33 23 58L20 51H-20Z" fill="${c}"/>`],
  long: c => [`<rect x="-28" y="36" width="56" height="68" rx="20" fill="${c}"/>`, `<path d="M-23 62Q-26 33 0 32Q26 33 23 62Q18 45 0 41Q-18 45 -23 62Z" fill="${c}"/>`],
  curly: c => ['', curls.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join('')],
  spiky: c => ['', `<path d="M-23 60L-28 42L-19 44L-20 29L-8 36L-2 23L7 35L18 27L18 42L28 42L23 60Q14 47 0 47Q-14 47 -23 60Z" fill="${c}"/>`],
  pigtails: c => [`<ellipse cx="-31" cy="66" rx="9" ry="14" fill="${c}"/><ellipse cx="31" cy="66" rx="9" ry="14" fill="${c}"/>`, `<path d="${cap}" fill="${c}"/>`],
  beanie: (c, t) => ['', `<path d="M-23 62V50H-18V62Z M23 62V50H18V62Z" fill="${c}"/><path d="M-22 47Q-22 25 0 25Q22 25 22 47Z" fill="${t}"/><rect x="-25" y="43" width="50" height="10" rx="5" fill="#fff4dc"/>`],
  cap: (c, t) => ['', `<path d="M-23 62V48H-17V62Z M23 62V48H17V62Z" fill="${c}"/><path d="M-22 49Q-22 28 0 28Q22 28 22 49Z" fill="${t}"/><path d="M-6 45H33Q36 52 28 52H-6Z" fill="${t}"/>`],
  bald: () => ['', ''],
};
const pick = (list, i) => list[Number.isInteger(i) && i >= 0 && i < list.length ? i : 0];

function person(look) {
  const skin = pick(SKIN, look.skin), hair = pick(HAIR, look.hairColor), top = pick(TOPS, look.top), other = pick(TOPS, (look.top + 3) % TOPS.length);
  const [back, front] = (Object.hasOwn(HAIRS, look.hair) ? HAIRS[look.hair] : HAIRS.short)(hair, other);
  const extra = {
    glasses: `<g fill="#ffffff88"><circle cx="-9" cy="61" r="7"/><circle cx="9" cy="61" r="7"/><path d="M-2 61H2"/></g>`,
    headphones: `<path d="M-23 60Q-25 27 0 27Q25 27 23 60" fill="none" stroke="${INK}" stroke-width="6"/><rect x="-30" y="53" width="11" height="19" rx="5" fill="${other}"/><rect x="19" y="53" width="11" height="19" rx="5" fill="${other}"/>`,
    beard: `<path d="M-21 64Q-20 85 0 86Q20 85 21 64Q14 71 0 70Q-14 71 -21 64Z" fill="${look.hair === 'bald' ? HAIR[1] : hair}"/>`,
  }[look.extra] || '';
  const arm = (s, x, y, cls) => `<g class="${cls}"><path d="M${s * 21} 97L${s * x} ${y}" stroke="${INK}" stroke-width="14" stroke-linecap="round"/><path d="M${s * 21} 97L${s * x} ${y}" stroke="${top}" stroke-width="9.5" stroke-linecap="round"/><circle cx="${s * x}" cy="${y}" r="6" fill="${skin}"/></g>`;
  const mouthY = look.extra === 'beard' ? 74 : 71;
  return {
    body: `<g class="up">${arm(-1, 40, 66, 'armup l')}${arm(1, 40, 66, 'armup r')}</g>
      <path d="M-30 150Q-31 88 -12 86H12Q31 88 30 150Z" fill="${top}"/><path d="M-8 86Q0 96 8 86" fill="${skin}"/>
      <g class="head">${back}<circle cx="-22" cy="62" r="5" fill="${skin}"/><circle cx="22" cy="62" r="5" fill="${skin}"/>
        <rect x="-22" y="38" width="44" height="45" rx="20" fill="${skin}"/>
        ${look.extra === 'beard' ? extra : ''}
        <g stroke="none"><circle cx="-14" cy="69" r="4" fill="#ff7a6b66"/><circle cx="14" cy="69" r="4" fill="#ff7a6b66"/>
        <g class="eyes" fill="${INK}"><ellipse cx="-8.5" cy="61" rx="2.8" ry="3.8"/><ellipse cx="8.5" cy="61" rx="2.8" ry="3.8"/></g></g>
        <g fill="none" stroke-linecap="round"><path class="m-idle" d="M-5 ${mouthY}Q0 ${mouthY + 4} 5 ${mouthY}"/><path class="m-work" d="M-3 ${mouthY + 1}H4"/>
        <path class="m-done" d="M-7 ${mouthY - 1}Q0 ${mouthY + 10} 7 ${mouthY - 1}Z" fill="#7c2438"/><path class="m-error" d="M-6 ${mouthY + 3}Q-3 ${mouthY - 2} 0 ${mouthY + 2}T6 ${mouthY + 1}"/></g>
        ${front}${look.extra === 'beard' ? '' : extra}
        <path class="sweat" d="M27 42Q33 51 27 53Q21 51 27 42Z" fill="#8fd3ff"/></g>`,
    hands: `<g class="type">${arm(-1, 28, 119, 'hand l')}${arm(1, 28, 119, 'hand r')}</g>`,
    top,
  };
}

const sticky = (x, y, c) => `<rect x="${x}" y="${y}" width="13" height="12" fill="${c}"/>`;
const windowPane = (x, y) => `<rect x="${x}" y="${y}" width="42" height="44" rx="3" fill="#22385e"/><circle cx="${x + 30}" cy="${y + 13}" r="6" fill="#fff0c2" stroke="none"/><path d="M${x + 21} ${y}V${y + 44}M${x} ${y + 24}H${x + 42}"/>`;
const plant = x => `<path d="M${x} 124Q${x - 17} 108 ${x - 13} 92Q${x} 100 ${x} 120Q${x + 2} 96 ${x + 15} 88Q${x + 17} 108 ${x} 124Z" fill="#4f9d5d"/><path d="M${x - 10} 122H${x + 10}L${x + 7} 144H${x - 7}Z" fill="#d9703f"/>`;
const PROPS = {
  producer: `<rect x="24" y="26" width="132" height="70" rx="4" fill="#fdfcf5"/><path d="M68 26V96M112 26V96"/><g>${sticky(32, 36, '#f2b134')}${sticky(48, 52, '#e88')}${sticky(33, 70, '#8fd0a5')}${sticky(77, 38, '#8fbdf0')}${sticky(92, 60, '#f2b134')}${sticky(120, 40, '#8fd0a5')}${sticky(136, 56, '#c5a3ea')}</g>${plant(182)}
    ${windowPane(342, 28)}<path d="M404 70H466" stroke-width="5"/><path d="M416 38H432V50Q431 60 424 60Q417 60 416 50Z M420 60H428V68H420Z" fill="#f7c843"/><rect x="442" y="42" width="7" height="25" fill="#e4572e"/><rect x="450" y="47" width="8" height="20" fill="#4a7bd0"/>
    <rect x="404" y="98" width="62" height="46" rx="3" fill="#b9744a"/><path d="M404 121H466M430 109H440M430 132H440"/>`,
  design: `<rect x="12" y="24" width="66" height="54" rx="3" fill="#c98f57"/><path d="M20 66Q30 40 44 56T70 36" fill="none" stroke="#e4572e" stroke-dasharray="4 4"/><rect x="18" y="30" width="15" height="14" fill="#fff7dd"/><circle cx="70" cy="36" r="4" fill="#e4572e"/>
    <g transform="rotate(10 205 122)"><rect x="190" y="110" width="28" height="28" rx="6" fill="#fff"/><g fill="${INK}" stroke="none"><circle cx="198" cy="118" r="2.6"/><circle cx="210" cy="130" r="2.6"/><circle cx="204" cy="124" r="2.6"/></g></g><path d="M176 34H228" stroke-width="5"/><rect x="182" y="13" width="8" height="19" fill="#4a7bd0"/><rect x="191" y="10" width="8" height="22" fill="#f2b134"/><rect x="200" y="15" width="8" height="17" fill="#2a9d8f"/>`,
  gameplay: `<rect x="14" y="28" width="60" height="44" rx="4" fill="#fdfcf5"/><path d="M27 42Q44 36 61 42Q70 60 62 62Q56 62 52 55H36Q32 62 26 62Q18 60 27 42Z" fill="#7a5bd0"/><path d="M34 45V52M30.500 48.500H37.500" stroke="#fff"/><circle cx="55" cy="48" r="2.500" fill="#f2b134" stroke="none"/>
    <path d="M186 144V54Q186 42 198 42H222Q230 42 230 54V144Z" fill="#e4572e"/><rect x="193" y="54" width="30" height="26" rx="2" fill="#1d2b57"/><path class="led" d="M200 72H205V66H211V60H217" stroke="#7df0b2" fill="none"/><path d="M186 92H230"/><circle cx="198" cy="88" r="3" fill="#f7c843"/><circle cx="216" cy="88" r="3" fill="#7df0b2"/>`,
  frontend: `<rect x="12" y="26" width="68" height="50" rx="5" fill="#fff"/><path d="M12 38H80"/><g stroke="none"><circle cx="19" cy="32" r="2.200" fill="#e4572e"/><circle cx="26" cy="32" r="2.200" fill="#f2b134"/><circle cx="33" cy="32" r="2.200" fill="#2a9d8f"/><rect x="19" y="45" width="24" height="24" rx="3" fill="#8fbdf0"/><path d="M49 47H73V51H49ZM49 56H68V60H49Z" fill="#c9ccd8"/></g>${plant(212)}<path d="M184 48L174 58L184 68M212 48L222 58L212 68M202 44L194 72" fill="none" stroke-width="4"/>`,
  uiux: `<g>${['#e4572e', '#f2b134', '#2a9d8f', '#4a7bd0', '#8a5fc4', '#d65a8c'].map((c, i) => `<rect x="${14 + (i % 3) * 21}" y="${28 + (i > 2 ? 21 : 0)}" width="18" height="18" rx="4" fill="${c}"/>`).join('')}</g>
    <rect x="186" y="26" width="36" height="62" rx="7" fill="#fff"/><rect x="192" y="35" width="24" height="17" rx="2" fill="#f3c4da"/><path d="M193 60H215M193 67H208"/><rect x="192" y="73" width="24" height="8" rx="4" fill="#d65a8c"/>`,
  artist: `<path d="M22 146L42 74L62 146M42 60V74" fill="none" stroke-width="4"/><rect x="14" y="58" width="56" height="52" rx="2" fill="#fffdf4"/><path d="M14 98Q28 78 42 92T70 84V110H14Z" fill="#7a9e3a"/><circle cx="55" cy="72" r="6" fill="#e4572e"/>
    <path d="M178 62H230" stroke-width="5"/><g><rect x="182" y="42" width="13" height="18" rx="2" fill="#4a7bd0"/><rect x="198" y="42" width="13" height="18" rx="2" fill="#d65a8c"/><rect x="214" y="42" width="13" height="18" rx="2" fill="#2a9d8f"/></g><path d="M200 146V120H222V146Z" fill="#b9744a"/><path d="M205 120L200 100M211 120V96M217 120L223 102" stroke-width="4"/>`,
  sound: `<rect x="12" y="74" width="40" height="70" rx="4" fill="#3a3f63"/><circle cx="32" cy="93" r="9" fill="#8a8fb8"/><circle class="cone" cx="32" cy="122" r="14" fill="#8a8fb8"/><rect x="192" y="74" width="40" height="70" rx="4" fill="#3a3f63"/><circle cx="212" cy="93" r="9" fill="#8a8fb8"/><circle class="cone" cx="212" cy="122" r="14" fill="#8a8fb8"/>
    <path d="M16 44H26L32 30L42 58L50 36L56 44H72" fill="none" stroke-width="4"/><path d="M194 52V28L218 23V47" fill="none" stroke-width="4"/><circle cx="189" cy="52" r="5" fill="${INK}"/><circle cx="213" cy="47" r="5" fill="${INK}"/>`,
  backend: [0, 1, 2].map(i => `<path d="M14 ${122 - i * 28}V${140 - i * 28}Q36 ${150 - i * 28} 58 ${140 - i * 28}V${122 - i * 28}Z" fill="${['#2a9d8f', '#f2b134', '#e4572e'][i]}"/><ellipse cx="36" cy="${122 - i * 28}" rx="22" ry="7" fill="${['#2a9d8f', '#f2b134', '#e4572e'][i]}"/>`).join('') + windowPane(182, 30) + `<path d="M196 146V124H218V146Z" fill="#fff"/><path d="M218 129Q227 129 227 135T218 141" fill="none"/>`,
  devops: [14, 186].map((x, k) => `<rect x="${x}" y="42" width="42" height="102" rx="4" fill="#3a4468"/>${[0, 1, 2, 3].map(i => `<rect x="${x + 5}" y="${50 + i * 23}" width="32" height="16" rx="2" fill="#1f2848"/><circle class="led" style="animation-delay:${(i + k) * .23}s" cx="${x + 13}" cy="${58 + i * 23}" r="3" fill="${i % 2 ? '#f7c843' : '#7df0b2'}"/><path d="M${x + 21} ${58 + i * 23}H${x + 32}" stroke="#6c78a8"/>`).join('')}`).join(''),
  qa: `<path d="M176 60H230" stroke-width="5"/><path d="M186 34Q186 30 190 30H212Q216 30 216 34V57H186Z" fill="#dff3f8"/><rect x="190" y="24" width="22" height="7" fill="#c98f57"/><ellipse cx="201" cy="47" rx="7" ry="5.500" fill="#d94f4f"/><path d="M201 42V52M193 42L196 45M193 53L196 50M209 42L206 45M209 53L206 50"/>
    <rect x="14" y="28" width="46" height="58" rx="3" fill="#fff"/><rect x="28" y="23" width="18" height="9" rx="3" fill="#b4b9c9"/><path d="M21 43L25 47L31 39M21 57L25 61L31 53" stroke="#2a9d8f" fill="none"/><path d="M37 43H53M37 57H53M37 71H53M22 71H30"/><circle cx="208" cy="112" r="13" fill="#dff3f8"/><path d="M199 122L188 142" stroke-width="6"/>`,
  spare: `${windowPane(20, 30)}${plant(212)}<rect x="178" y="30" width="44" height="34" rx="3" fill="#fff"/><path d="M184 57L195 42L203 51L209 45L217 57Z" fill="#7a9e3a"/>`,
};
const confetti = Array.from({ length: 14 }, (_, i) => `<rect class="bit" style="animation-delay:${(i % 5) * .07}s;--x:${((i * 37) % 130) - 65}px;--r:${i * 67}deg" x="-3" y="20" width="6" height="9" fill="${TOPS[i % TOPS.length]}" stroke="none"/>`).join('');

function roomSvg(look, wide) {
  const kind = Object.hasOwn(PROPS, look.room) && (look.room !== 'producer' || wide) ? look.room : 'spare';
  const w = wide ? 490 : 240, cx = wide ? 254 : 122, p = person(look);
  return `<svg viewBox="0 0 ${w} 160" preserveAspectRatio="xMidYMax slice" aria-hidden="true" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round">
    <rect x="-60" y="-60" width="${w + 120}" height="200" fill="${WALLS[kind]}" stroke="none"/><rect x="-60" y="138" width="${w + 120}" height="30" fill="#8c5a44"/><path d="M-60 138H${w + 60}"/>
    ${PROPS[kind]}
    <rect class="night" x="-60" y="-60" width="${w + 120}" height="240" fill="#1a2350" stroke="none"/>
    <path class="beam" d="M${cx - 14} 10L${cx - 92} 160H${cx + 92}L${cx + 14} 10Z" fill="#fff3bf" stroke="none"/>
    <path d="M${cx} -60V4"/><path class="shade" d="M${cx - 17} 12Q${cx - 14} 2 ${cx} 2Q${cx + 14} 2 ${cx + 17} 12Z" fill="#5b628c"/>
    <g transform="translate(${cx} 24) scale(.88)"><g class="who">${p.body}</g>
      <rect x="-58" y="121" width="116" height="8" rx="3" fill="#d49a63"/><path d="M-48 129V150M48 129V150" stroke-width="5"/>
      <g class="laptop"><rect x="-20" y="96" width="40" height="26" rx="4" fill="#dfe3ee"/><path d="M0 103L5 109L0 115L-5 109Z" fill="${p.top}"/></g>
      ${p.hands}<g class="confetti">${confetti}</g></g>
  </svg>`;
}
const portraitSvg = look => `<svg viewBox="-43 12 86 82" aria-hidden="true" stroke="${INK}" stroke-width="2.500" stroke-linejoin="round">${person(look).body}</svg>`;

const any = list => list[Math.floor(Math.random() * list.length)];
const randomLook = () => ({ skin: any([0, 1, 2, 3]), hair: any(Object.keys(HAIRS)), hairColor: any([0, 1, 2, 3, 4, 5]), top: any(TOPS.map((_, i) => i)), extra: any(EXTRAS), room: 'spare' });
// Devs who were already in the project get a stable look from their name.
function lookFor(id) {
  let h = 7;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { skin: h % 4, hair: Object.keys(HAIRS)[h % 10], hairColor: (h >> 3) % 6, top: (h >> 5) % 10, extra: EXTRAS[(h >> 7) % 4], room: 'spare' };
}
