// Os desenhos do documento, em SVG puro: o mesmo desenho serve para o PDF, para a tela e para o celular.
// O texto entra por engine/desenhos.js. Medidas em px de um quadro de 1690 de largura.
import React from 'react';
import { quebra } from '../engine/desenhos';

const C = { roxo: '#4A2A6B', escuro: '#37194F', claro: '#F8F0E5', areia: '#EFE0CB', areia2: '#E2CDAF', cobre: '#B8743F', cobreT: '#855023', rubro: '#B3242E', tinta: '#2A2230', fraco: '#5D4C64', lilas: '#7B52A6', agua: '#D9CFE6' };
const SERIFA = 'Fraunces, serif'; const SEM = 'Manrope, sans-serif';
// Texto que quebra sozinho. y é o topo do bloco; `meio` centra na vertical dentro da altura h.
function T({ x, y, w, t, s = 30, max = 4, cor = C.tinta, f = SEM, p = 500, a = 'start', lh = 1.28, h, base }) {
  const { linhas, corpo } = quebra(t, w, s, max);
  const alt = linhas.length * corpo * lh;
  const y0 = h ? y + (h - alt) / 2 : base ? y - alt : y;
  return <text x={x} fontFamily={f} fontWeight={p} fontSize={corpo} fill={cor} textAnchor={a}>{linhas.map((l, i) => <tspan key={i} x={x} y={y0 + corpo * (0.94 + i * lh)}>{l}</tspan>)}</text>;
}
const altura = (t, w, s, max, lh = 1.28) => { const q = quebra(t, w, s, max); return q.linhas.length * q.corpo * lh; };
const Quadro = ({ h, r, children }) => <svg className="dz" viewBox={`0 0 1690 ${h}`} role="img" aria-label={r}>{children}</svg>;
const Aviso = ({ y, x = 845, a = 'middle' }) => <T x={x} y={y} w={900} t="Desenho ilustrativo, para explicar. Não são dados de pacientes." s={22} cor={C.fraco} a={a} />;

// ---------- 1. a ponte: o que falta entre hoje e o que a pessoa quer ----------
export function Ponte({ d }) {
  const n = d.falta.length; const x0 = 500; const x1 = 1190; const passo = (x1 - x0) / Math.max(1, n);
  const cartao = (x, cor, txt, tit, l) => <g><rect x={x} y={392} width={440} height={318} rx={28} fill={cor} /><T x={x + 36} y={422} w={368} t={tit} s={34} f={SERIFA} cor={txt} max={2} />{(() => { let y = 422 + altura(tit, 368, 34, 2) + 18; return l.map((t, i) => { const m = l.length > 2 ? 2 : l.length > 1 ? 3 : 6; const e = <T key={i} x={x + 36} y={y} w={368} t={t} s={28} cor={txt === C.claro ? '#EADDEF' : C.tinta} max={m} />; y += altura(t, 368, 28, m) + 12; return e; }); })()}</g>;
  return (
    <Quadro h={730} r={`A ponte: ${d.nome}, entre hoje e o que falta`}>
      <path d="M220 372C420 20 1270 20 1470 372" fill="none" stroke={C.roxo} strokeWidth={17} strokeLinecap="round" />
      {[0.24, 0.37, 0.5, 0.63, 0.76].map((k) => { const u = 1 - k; const px = u ** 3 * 220 + 3 * u * u * k * 420 + 3 * u * k * k * 1270 + k ** 3 * 1470; const py = u ** 3 * 372 + 3 * u * u * k * 20 + 3 * u * k * k * 20 + k ** 3 * 372; return <line key={k} x1={px} y1={py + 10} x2={px} y2={352} stroke={C.agua} strokeWidth={5} />; })}
      <T x={845} y={8} w={1000} t={`${d.nome}: a ponte`} s={44} f={SERIFA} cor={C.roxo} a="middle" max={1} />
      <T x={845} y={398} w={640} t="O que faltava até aqui" s={32} p={700} cor={C.rubro} a="middle" max={1} />
      <line x1={x0} y1={486} x2={x1} y2={486} stroke={C.rubro} strokeWidth={5} strokeDasharray="3 17" strokeLinecap="round" />
      {d.falta.map((t, i) => { const x = x0 + passo * (i + 0.5); return <g key={i}><circle cx={x} cy={486} r={15} fill={C.rubro} /><T x={x} y={522} w={Math.min(passo - 18, 520)} t={t} s={28} a="middle" max={6} /></g>; })}
      {cartao(0, C.areia, C.roxo, d.tHoje, d.hoje)}
      {cartao(1250, C.roxo, C.claro, d.fam ? 'O que a família quer' : 'O que quer de volta', d.quer)}
    </Quadro>
  );
}

// ---------- 2. o mecanismo: quatro modelos ----------
function Reserva({ m }) {
  return (
    <Quadro h={720} r="A poupança de saúde: cai com o que aconteceu e, com acompanhamento, vai sendo reposta">
      <line x1={90} y1={640} x2={1660} y2={640} stroke={C.areia2} strokeWidth={4} /><line x1={90} y1={40} x2={90} y2={640} stroke={C.areia2} strokeWidth={4} />
      <T x={116} y={36} w={420} t="Poupança de saúde" s={35} p={700} cor={C.cobreT} />
      <rect x={470} y={50} width={250} height={590} fill={C.areia} /><T x={595} y={66} w={236} t={m.evento} s={35} p={700} cor={C.fraco} a="middle" max={2} />
      <path d="M94 196C260 196 380 200 470 220C590 246 640 436 720 484" fill="none" stroke={C.fraco} strokeWidth={13} strokeLinecap="round" />
      <path d="M720 484C800 484 850 490 890 506C960 532 950 588 1030 604C1180 620 1420 622 1620 622" fill="none" stroke={C.rubro} strokeWidth={13} strokeLinecap="round" strokeDasharray="3 25" />
      <path d="M720 484C960 478 1260 370 1620 262L1620 640L720 640Z" fill={C.roxo} opacity={0.07} />
      <path d="M720 484C960 478 1260 370 1620 262" fill="none" stroke={C.roxo} strokeWidth={17} strokeLinecap="round" />
      <circle cx={720} cy={484} r={23} fill={C.cobre} /><T x={752} y={420} w={300} t={m.marco} s={39} p={700} cor={C.cobreT} />
      <T x={116} y={140} w={340} t="Antes" s={35} cor={C.fraco} />
      <T x={1620} y={196} w={760} t={`Com o ${m.nome}`.replace(/^Com o (O|A) /, (_, y) => `Com ${y.toLowerCase()} `)} s={44} f={SERIFA} cor={C.roxo} a="end" max={1} />
      <T x={1620} y={556} w={600} t="Sem ninguém acompanhando" s={35} p={700} cor={C.rubro} a="end" max={1} />
      <T x={742} y={556} w={190} t="Um problema pequeno pesa" s={30} cor={C.fraco} max={2} />
      <Aviso y={672} x={90} a="start" />
    </Quadro>
  );
}
function Ciclo({ m }) {
  const n = m.nos.length; const cx = 845; const cy = 350; const rx = 392; const ry = 235;
  const pt = (k) => { const a = -Math.PI / 2 + (k / n) * Math.PI * 2; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; };
  const seta = (k) => { const [x, y] = pt(k + 0.5); const [x2, y2] = pt(k + 0.52); const g = (Math.atan2(y2 - y, x2 - x) * 180) / Math.PI; return <path key={k} d="M-15 -15L13 0L-15 15" transform={`translate(${x} ${y}) rotate(${g})`} fill="none" stroke={C.rubro} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />; };
  const larg = n > 4 ? 260 : 300; const meio = Math.ceil(m.causas.length / 2);
  return (
    <Quadro h={720} r={`A roda: ${m.nos.join(', ')}`}>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke={C.rubro} strokeWidth={8} strokeDasharray="3 20" strokeLinecap="round" />
      {m.nos.map((_, k) => seta(k))}
      <circle cx={cx} cy={cy} r={118} fill={C.roxo} /><T x={cx} y={cy - 100} h={200} w={196} t={m.nome} s={39} f={SERIFA} cor={C.claro} a="middle" max={4} />
      {m.nos.map((t, k) => { const [x, y] = pt(k); return <g key={k}><rect x={x - larg / 2} y={y - 54} width={larg} height={108} rx={26} fill={C.areia} stroke={C.claro} strokeWidth={10} /><T x={x} y={y - 54} h={108} w={larg - 44} t={t} s={38} f={SERIFA} cor={C.roxo} a="middle" max={2} /></g>; })}
      {m.causas.length > 0 && [m.causas.slice(0, meio), m.causas.slice(meio)].map((l, j) => l.map((t, i) => <g key={`${j}${i}`}><rect x={j ? 1410 : 0} y={172 + i * 132} width={280} height={120} rx={20} fill={C.agua} /><T x={j ? 1550 : 140} y={172 + i * 132} h={120} w={246} t={t} s={31} p={600} cor={C.escuro} a="middle" max={3} /></g>))}
      {m.causas.length > 0 && <T x={0} y={120} w={420} t="Onde a gente entra" s={32} p={700} cor={C.cobreT} />}
      {m.causas.length > 1 && <T x={1690} y={120} w={420} t="Tudo ao mesmo tempo" s={32} p={700} cor={C.cobreT} a="end" />}
    </Quadro>
  );
}
function Sanfona({ m }) {
  return (
    <Quadro h={720} r="O vai e volta: cada tentativa melhora e volta; com acompanhamento, a melhora vai se firmando">
      <line x1={60} y1={640} x2={1660} y2={640} stroke={C.areia2} strokeWidth={4} /><line x1={60} y1={40} x2={60} y2={640} stroke={C.areia2} strokeWidth={4} />
      <T x={86} y={34} w={420} t="O problema" s={35} p={700} cor={C.cobreT} />
      <path d="M64 170C150 170 190 330 260 330C330 330 370 140 450 140C530 140 570 340 650 340C730 340 770 112 850 112C930 112 970 330 1050 330C1130 330 1180 86 1270 86C1380 86 1440 200 1620 120" fill="none" stroke={C.rubro} strokeWidth={13} strokeLinecap="round" strokeDasharray="3 25" />
      <path d="M64 170C300 210 420 300 620 372C700 400 740 372 810 402C1000 480 1240 528 1620 540L1620 640L64 640Z" fill={C.roxo} opacity={0.07} />
      <path d="M64 170C300 210 420 300 620 372C700 400 740 372 810 402C1000 480 1240 528 1620 540" fill="none" stroke={C.roxo} strokeWidth={17} strokeLinecap="round" />
      {[[260, 330], [650, 340], [1050, 330]].map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r={17} fill={C.rubro} /></g>)}
      <T x={1640} y={210} w={560} t="Sozinho, a cada tentativa" s={37} p={700} cor={C.rubro} a="end" max={1} />
      <T x={1620} y={412} w={760} t={`Com o ${m.nome}`.replace(/^Com o (O|A) /, (_, y) => `Com ${y.toLowerCase()} `)} s={44} f={SERIFA} cor={C.roxo} a="end" max={1} />
      <circle cx={700} cy={387} r={21} fill={C.cobre} /><T x={400} y={478} w={470} t="Dia ruim também acontece: a gente ajusta e segue" s={31} cor={C.fraco} a="middle" max={2} />
      <Aviso y={672} x={60} a="start" />
    </Quadro>
  );
}
function Iceberg({ m }) {
  const l = m.causas.length > 1 ? m.causas : ['A primeira causa', 'A segunda causa', 'A terceira causa'];
  const cols = l.length > 4 ? 3 : 2; const lin = Math.ceil(l.length / cols); const w = cols === 3 ? 300 : 380; const h = lin > 1 ? 124 : 150;
  return (
    <Quadro h={720} r={`O iceberg: em cima, ${m.ponta}; embaixo, ${l.join(', ')}`}>
      <rect x={0} y={232} width={1690} height={488} rx={28} fill={C.agua} />
      <path d="M690 232L770 96L838 128L900 26L978 146L1040 232Z" fill={C.cobre} />
      <path d="M352 232L1338 232L1424 372L1300 604L1010 706L640 700L386 590L262 384Z" fill={C.roxo} />
      <path d="M0 232C70 218 120 246 190 232S310 218 380 232" fill="none" stroke={C.lilas} strokeWidth={6} /><path d="M1310 232C1380 218 1430 246 1500 232S1620 218 1690 232" fill="none" stroke={C.lilas} strokeWidth={6} />
      <T x={1070} y={70} w={560} t={m.ponta} s={42} f={SERIFA} cor={C.cobreT} max={2} /><T x={660} y={96} w={560} t="O que aparece" s={32} p={700} cor={C.fraco} a="end" />
      <T x={845} y={258} w={700} t="O que está embaixo, e o plano cuida ao mesmo tempo" s={30} p={700} cor="#E3B07D" a="middle" max={1} />
      {l.map((t, i) => { const r = Math.floor(i / cols); const na = Math.min(cols, l.length - r * cols); const x = 845 + (i % cols - (na - 1) / 2) * (w + 22) - w / 2; const y = 320 + r * (h + 22) + (lin === 1 ? 50 : 0); return <g key={i}><rect x={x} y={y} width={w} height={h} rx={22} fill={C.claro} /><T x={x + w / 2} y={y} h={h} w={w - 40} t={t} s={33} f={SERIFA} cor={C.roxo} a="middle" max={3} /></g>; })}
    </Quadro>
  );
}
const MODELO = { reserva: Reserva, ciclo: Ciclo, sanfona: Sanfona, iceberg: Iceberg };
export function Mecanismo({ m }) { const D = MODELO[m.tipo]; return <D m={m} />; }

// ---------- 3. a escada da jornada ----------
export function Escada({ d }) {
  const n = d.fases.length; const w = (1690 - (n - 1) * 18) / n; const base = d.fases.some((x) => x.d.length > 70 || x.t.length > 24) ? 240 : 330; const sobe = (base - 80) / (n - 1);
  const cores = [C.areia, '#DCCBE6', '#C9B3DD', C.lilas, C.roxo]; const cor = (i) => cores[n === 1 ? 4 : Math.round((i / (n - 1)) * 4)]; const esc = (i) => Math.round((i / Math.max(1, n - 1)) * 4) > 2;
  const topo = (i) => base - i * sobe;
  return (
    <Quadro h={720} r={`A jornada: ${d.fases.map((x) => x.t).join(', ')}`}>
      {d.fases.map((x, i) => { const X = i * (w + 18); const y = topo(i); const c = esc(i) ? C.claro : C.roxo; const ht = altura(x.t, w - 68, 40, 3, 1.16); return <g key={i}><rect x={X} y={y} width={w} height={720 - y} rx={26} fill={cor(i)} /><T x={X + 34} y={y + 26} w={90} t={String(i + 1)} s={66} f={SERIFA} cor={esc(i) ? '#E3B07D' : C.cobreT} /><T x={X + 34} y={y + 118} w={w - 68} t={x.t} s={40} f={SERIFA} cor={c} max={3} lh={1.16} />{x.d && <T x={X + 34} y={y + 118 + ht + 16} w={w - 68} t={x.d} s={29} cor={esc(i) ? '#F1E6F3' : C.tinta} max={Math.max(2, Math.floor((720 - y - 118 - ht - 34) / 26))} />}</g>; })}
      {d.destino.length > 0 && <g><T x={0} y={10} w={700} t="Para onde ele caminha" s={29} p={700} cor={C.cobreT} />{(() => { let y = 58; const larg = Math.max(560, (w + 18) * Math.max(1, Math.floor(n / 2)) - 40); return d.destino.map((t, i) => { const e = <T key={i} x={0} y={y} w={larg} t={t} s={d.destino.length > 1 ? 38 : 42} f={SERIFA} cor={C.roxo} max={3} lh={1.18} />; y += altura(t, larg, 38, 3, 1.18) + 12; return e; }); })()}</g>}
    </Quadro>
  );
}

// ---------- 4. a roda da equipe ----------
export function Equipe({ d }) {
  const n = d.l.length; const junto = d.junto.length > 0; const cx = junto ? 560 : 845; const cy = 360; const rx = junto ? 420 : 560; const ry = 262; const r = n > 6 ? 88 : 100;
  const pt = (i) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2 + (n % 2 ? 0 : Math.PI / n); return [cx + rx * Math.cos(a), cy + ry * Math.sin(a) * (n < 4 ? 0.9 : 1)]; };
  return (
    <Quadro h={730} r={`A equipe: ${d.centro} no centro, com ${d.l.map((x) => x.t).join(', ')}`}>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke={C.agua} strokeWidth={8} />
      {d.l.map((x, i) => { const [a, b] = pt(i); return <line key={i} x1={cx} y1={cy} x2={a} y2={b} stroke={C.lilas} strokeWidth={6} />; })}
      <circle cx={cx} cy={cy} r={138} fill={C.roxo} stroke={C.claro} strokeWidth={12} /><T x={cx} y={cy - 118} h={200} w={220} t={d.centro} s={36} f={SERIFA} cor={C.claro} a="middle" max={4} lh={1.15} /><T x={cx} y={cy + 72} w={200} t="coordena tudo" s={25} cor="#D9C4EA" a="middle" />
      {d.l.map((x, i) => { const [a, b] = pt(i); return <g key={i}><rect x={a - 140} y={b - r / 2 - 6} width={280} height={r + 12} rx={26} fill={C.areia} stroke={C.claro} strokeWidth={10} /><T x={a} y={b - r / 2 + 4} h={x.d ? r * 0.54 : r - 8} w={248} t={x.t} s={32} f={SERIFA} cor={C.roxo} a="middle" max={1} />{x.d && <T x={a} y={b + 8} w={248} t={x.d} s={25} cor={C.tinta} a="middle" max={1} />}</g>; })}
      {junto && <g><T x={1190} y={360 - (d.junto.length * 84 + 60) / 2} w={500} t="Já dentro do cuidado" s={29} p={700} cor={C.cobreT} />{d.junto.map((t, i) => { const y = 360 - (d.junto.length * 84 + 60) / 2 + 62 + i * 84; return <g key={i}><line x1={1190} y1={y - 6} x2={1690} y2={y - 6} stroke={C.areia2} strokeWidth={3} /><T x={1190} y={y} h={70} w={500} t={t} s={33} f={SERIFA} cor={C.roxo} max={2} lh={1.08} /></g>; })}</g>}
    </Quadro>
  );
}

// ---------- 5 e 6. entre as consultas: a linha do tempo e o ciclo da semana ----------
export function Rotina({ d }) {
  const x0 = 400; const x1 = 1660; const px = (k) => x0 + k * (x1 - x0); const n = d.semanas; const dentro = Math.max(2, d.consultas);
  return (
    <Quadro h={730} r="Entre uma consulta e outra: o acompanhamento de toda semana">
      <T x={0} y={50} h={80} w={360} t="Consulta avulsa" s={34} f={SERIFA} cor={C.fraco} max={1} /><line x1={px(0)} y1={90} x2={px(1)} y2={90} stroke={C.areia2} strokeWidth={5} strokeDasharray="3 17" strokeLinecap="round" />
      {[0, 1].map((k) => <circle key={k} cx={px(k)} cy={90} r={22} fill={C.fraco} />)}<rect x={795} y={62} width={470} height={56} fill={C.claro} /><T x={1030} y={62} h={56} w={460} t="ninguém acompanha" s={30} p={700} cor={C.rubro} a="middle" max={1} />
      <T x={0} y={190} h={80} w={360} t="Com o plano" s={34} f={SERIFA} cor={C.roxo} max={1} /><line x1={px(0)} y1={230} x2={px(1)} y2={230} stroke={C.roxo} strokeWidth={7} strokeLinecap="round" />
      {Array.from({ length: n }, (_, i) => <circle key={i} cx={px((i + 0.5) / n)} cy={230} r={n > 30 ? 8 : 11} fill={C.cobre} />)}
      {Array.from({ length: dentro }, (_, i) => <circle key={i} cx={px(dentro > 1 ? i / (dentro - 1) : 0)} cy={230} r={dentro > 14 ? 17 : 24} fill={C.roxo} stroke={C.claro} strokeWidth={6} />)}
      <circle cx={px(0) + 6} cy={312} r={14} fill={C.roxo} /><T x={px(0) + 34} y={293} w={260} t="Consulta" s={27} /><circle cx={px(0) + 256} cy={312} r={10} fill={C.cobre} /><T x={px(0) + 280} y={293} w={420} t="Contato da semana" s={27} /><T x={1660} y={295} w={620} t="A consulta muda de lugar quando a pessoa precisa." s={24} cor={C.fraco} a="end" max={1} />
      <T x={0} y={388} w={900} t="O que acontece em cada semana" s={32} p={700} cor={C.cobreT} />
      {d.passos.map(([t, s], i) => { const X = i * 424; const r = i === 3; return <g key={i}><path d={`M${X + 22} 446H${X + 372}L${X + 414} 576L${X + 372} 706H${X + 22}Q${X} 706 ${X} 684V468Q${X} 446 ${X + 22} 446Z`} fill={r ? C.roxo : C.areia} /><T x={X + 32} y={470} w={320} t={t} s={36} f={SERIFA} cor={r ? C.claro : C.roxo} max={2} lh={1.14} /><T x={X + 32} y={470 + altura(t, 320, 36, 2, 1.14) + 14} w={312} t={s} s={28} cor={r ? '#EADDEF' : C.tinta} max={4} /></g>; })}
    </Quadro>
  );
}

// ---------- 7. os dois caminhos: a comparação da pessoa, desenhada ----------
export function DoisCaminhos({ d }) {
  return (
    <Quadro h={720} r="Os dois caminhos da comparação">
      <rect x={0} y={0} width={820} height={720} rx={30} fill={C.areia} /><rect x={870} y={0} width={820} height={720} rx={30} fill={C.roxo} />
      <T x={48} y={40} w={720} t="Sem acompanhamento" s={34} p={700} f={SEM} cor={C.rubro} /><T x={918} y={40} w={720} t="Com acompanhamento" s={34} p={700} f={SEM} cor="#E3B07D" />
      <path d="M60 210L170 168L236 222L330 140L410 214L500 160L590 226L680 150L760 196" fill="none" stroke={C.fraco} strokeWidth={34} strokeLinejoin="round" strokeLinecap="round" /><path d="M60 210L170 168L236 222L330 140L410 214L500 160L590 226L680 150L760 196" fill="none" stroke={C.areia} strokeWidth={4} strokeDasharray="10 26" />
      {[[236, 222], [500, 160], [680, 150]].map(([x, y]) => <path key={x} d={`M${x - 12} ${y - 12}l24 24m0 -24l-24 24`} stroke={C.rubro} strokeWidth={9} strokeLinecap="round" />)}
      <path d="M930 214C1120 214 1180 150 1320 150S1520 196 1632 168" fill="none" stroke={C.lilas} strokeWidth={34} strokeLinecap="round" /><path d="M930 214C1120 214 1180 150 1320 150S1520 196 1632 168" fill="none" stroke={C.claro} strokeWidth={4} strokeDasharray="22 22" />
      {[[1130, 193], [1400, 158]].map(([x, y]) => <circle key={x} cx={x} cy={y} r={13} fill="#E3B07D" />)}
      <T x={48} y={280} h={400} w={724} t={d.sem} s={42} f={SERIFA} cor={C.roxo} max={9} lh={1.24} /><T x={918} y={280} h={400} w={724} t={d.com} s={42} f={SERIFA} cor={C.claro} max={9} lh={1.24} />
    </Quadro>
  );
}
