/** Drawn food, seen from above and lit from the top left. The dataset has no photos, so each dish gets its own picture. */
import type { ReactNode } from "react";

type Art =
  | { kind: "curry"; gravy: string; bits: string; bowl?: string; round?: boolean }
  | { kind: "rice"; rice: string; bits: string; egg?: boolean }
  | { kind: "noodles" } | { kind: "dosa"; fill: string } | { kind: "idli" } | { kind: "vada" } | { kind: "paratha" } | { kind: "bhature" }
  | { kind: "bun"; fill: string } | { kind: "pavbhaji" } | { kind: "roll" } | { kind: "fish" } | { kind: "thali" }
  | { kind: "balls"; ball: string; syrup: string; bits: string } | { kind: "salad"; base: string; bits: string } | { kind: "slab"; top: string; side: string; nuts: string };

/** First match wins, so specific names come before general ones. */
const MENU: [RegExp, Art][] = [
  [/mysore/i, { kind: "dosa", fill: "#b8321c" }], [/dosa/i, { kind: "dosa", fill: "#e8b23a" }], [/idli/i, { kind: "idli" }], [/medu vada/i, { kind: "vada" }],
  [/vada pav/i, { kind: "bun", fill: "#d98a1f" }], [/dabeli/i, { kind: "bun", fill: "#a8321f" }], [/pav bhaji/i, { kind: "pavbhaji" }], [/roll/i, { kind: "roll" }],
  [/paratha/i, { kind: "paratha" }], [/bhature/i, { kind: "bhature" }], [/thali/i, { kind: "thali" }], [/noodle/i, { kind: "noodles" }], [/fish/i, { kind: "fish" }],
  [/egg biryani/i, { kind: "rice", rice: "#eeb14a", bits: "#8a3b16", egg: true }], [/egg fried/i, { kind: "rice", rice: "#f3dc9a", bits: "#5f9e3a", egg: true }],
  [/mutton/i, { kind: "rice", rice: "#e39a35", bits: "#5e2413" }], [/chicken biryani/i, { kind: "rice", rice: "#f0ab35", bits: "#a84a1a" }],
  [/paneer biryani/i, { kind: "rice", rice: "#f2bb50", bits: "#fff3d6" }], [/biryani/i, { kind: "rice", rice: "#f4c45f", bits: "#4f8f33" }],
  [/schezwan/i, { kind: "rice", rice: "#e2632b", bits: "#4f8f33" }], [/lemon/i, { kind: "rice", rice: "#ffdc4d", bits: "#8a4b1c" }], [/jeera/i, { kind: "rice", rice: "#fbf3df", bits: "#7a5327" }],
  [/khichdi/i, { kind: "curry", gravy: "#e6b84a", bits: "#4f8f33", bowl: "#8d4a2b" }], [/upma/i, { kind: "rice", rice: "#f6e6b8", bits: "#3f7f35" }],
  [/salad/i, { kind: "salad", base: "#6fae3f", bits: "#f3e3bd" }], [/sprouts/i, { kind: "salad", base: "#a9c94b", bits: "#c8361f" }], [/bhel/i, { kind: "salad", base: "#e9b955", bits: "#c8361f" }],
  [/grilled/i, { kind: "salad", base: "#6fae3f", bits: "#b5601f" }], [/pani puri/i, { kind: "balls", ball: "#d99a3a", syrup: "#5f8f3a", bits: "#7a4a16" }],
  [/gulab/i, { kind: "balls", ball: "#8a3a17", syrup: "#e6a63c", bits: "#8fbf5a" }], [/rasmalai/i, { kind: "balls", ball: "#ffedb0", syrup: "#fbd977", bits: "#7aa845" }],
  [/custard/i, { kind: "curry", gravy: "#ffdf80", bits: "#d8344a", bowl: "#f08fa5", round: true }],
  [/brownie/i, { kind: "slab", top: "#5b2b18", side: "#3d1a0d", nuts: "#c98d4e" }], [/chikki/i, { kind: "slab", top: "#d08a34", side: "#9c5e1b", nuts: "#f6d9a3" }],
  [/dal makhani/i, { kind: "curry", gravy: "#6e2e1a", bits: "#f7e3c0" }], [/butter chicken/i, { kind: "curry", gravy: "#e8682a", bits: "#a63d14" }],
  [/kadai/i, { kind: "curry", gravy: "#bf4420", bits: "#fff0cf", bowl: "#4a4a50" }], [/chilli paneer/i, { kind: "curry", gravy: "#a62b16", bits: "#ffe9bd", bowl: "#22566b" }], [/paneer/i, { kind: "curry", gravy: "#ea7128", bits: "#fff3d6" }],
  [/kung pao/i, { kind: "curry", gravy: "#8c2a14", bits: "#d99a4a", bowl: "#22566b" }], [/manchurian/i, { kind: "curry", gravy: "#6e2612", bits: "#a7521f", bowl: "#22566b", round: true }],
  [/prawn/i, { kind: "curry", gravy: "#e58a2b", bits: "#ff9d7a", round: true }], [/crab/i, { kind: "curry", gravy: "#c04a1c", bits: "#ff7a4a" }], [/chettinad/i, { kind: "curry", gravy: "#7d3414", bits: "#c06a2c", bowl: "#8d4a2b" }],
];
const FALLBACK: Art = { kind: "curry", gravy: "#c9551f", bits: "#f7d9a0" };

const SPOTS = [[37, 40], [57, 35], [66, 52], [47, 58], [32, 56], [51, 46], [60, 67], [44, 71], [70, 40], [40, 28]] as const;
const spots = (n: number, draw: (x: number, y: number, i: number) => ReactNode) => SPOTS.slice(0, n).map(([x, y], i) => <g key={i}>{draw(x, y, i)}</g>);

function Plate({ rim = "#cfd5db", inner = "#eef1f3", r = 44 }: { rim?: string; inner?: string; r?: number }) {
  return (
    <>
      <circle cx="53" cy="55" r={r} fill="#3a0a1c" opacity=".16" />
      <circle cx="50" cy="50" r={r} fill={rim} />
      <path d={`M${50 - r * 0.7} ${50 - r * 0.62}A${r * 0.94} ${r * 0.94} 0 0 1 ${50 + r * 0.4} ${50 - r * 0.85}`} fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="2.500" strokeLinecap="round" />
      <circle cx="50" cy="50" r={r * 0.83} fill={inner} />
    </>
  );
}
const Leaf = ({ x, y, turn = 0 }: { x: number; y: number; turn?: number }) => <path d="M0 0c3-5 9-5 12 0-3 5-9 5-12 0Z" fill="#4f9a3a" transform={`translate(${x} ${y}) rotate(${turn})`} />;
const Chutney = ({ x, y, c }: { x: number; y: number; c: string }) => (
  <><circle cx={x + 1} cy={y + 1.500} r="10" fill="#3a0a1c" opacity=".18" /><circle cx={x} cy={y} r="10" fill="#cfd5db" /><circle cx={x} cy={y} r="7.800" fill={c} /></>
);

function drawing(a: Art): ReactNode {
  switch (a.kind) {
    case "curry": return (
      <>
        <Plate rim={a.bowl ?? "#b9c1c9"} inner={a.gravy} />
        <path d="M20 58a31 31 0 0 0 56 10 36 36 0 0 1-56-10Z" fill="#3a0a1c" opacity=".14" />
        {spots(7, (x, y, i) => a.round
          ? <><circle cx={x + 1} cy={y + 2} r="8" fill="#3a0a1c" opacity=".2" /><circle cx={x} cy={y} r="8" fill={a.bits} /><circle cx={x - 2.500} cy={y - 2.500} r="2" fill="#fff" opacity=".45" /></>
          : <g transform={`rotate(${i * 37} ${x} ${y})`}><rect x={x - 6} y={y - 4} width="14" height="12" rx="3" fill="#3a0a1c" opacity=".2" /><rect x={x - 7} y={y - 6} width="14" height="12" rx="3" fill={a.bits} /></g>)}
        <Leaf x={48} y={50} turn={-30} /><Leaf x={52} y={52} turn={40} />
      </>
    );
    case "rice": return (
      <>
        <Plate />
        <path d="M22 54c-2-16 12-29 28-29s31 10 29 28c-1 15-14 23-29 23S24 68 22 54Z" fill={a.rice} />
        <path d="M24 60c6 12 16 16 27 16 14 0 26-7 28-21-8 9-18 12-29 12-10 0-19-2-26-7Z" fill="#3a0a1c" opacity=".12" />
        {SPOTS.map(([x, y], i) => <path key={i} d={`M${x - 4} ${y + 6}l6-3M${x + 5} ${y - 5}l4 4`} stroke="#fff" strokeOpacity=".75" strokeWidth="2" strokeLinecap="round" />)}
        {spots(5, (x, y, i) => <rect x={x - 5} y={y - 4} width="11" height="9" rx="3.500" fill={a.bits} transform={`rotate(${i * 50} ${x} ${y})`} />)}
        {a.egg && [[41, 45], [59, 56]].map(([x, y]) => <g key={x}><ellipse cx={x} cy={y} rx="10" ry="8" fill="#fff" /><circle cx={x} cy={y} r="4.500" fill="#ffb51f" /></g>)}
        <Leaf x={52} y={38} turn={20} />
      </>
    );
    case "noodles": return (
      <>
        <Plate rim="#22566b" inner="#2f6f88" />
        <circle cx="50" cy="51" r="31" fill="#e9b54e" />
        {[27, 21, 15, 9].map((r, i) => <circle key={r} cx={50 + (i % 2) * 2} cy={51 - i} r={r} fill="none" stroke={i % 2 ? "#c98a2c" : "#f8d98a"} strokeWidth="3" strokeDasharray={`${r * 1.700} 4`} />)}
        {spots(6, (x, y, i) => <rect x={x - 6} y={y - 1.500} width="13" height="4" rx="2" fill={["#d5371f", "#4f9a3a", "#f08a24"][i % 3]} transform={`rotate(${i * 55} ${x} ${y})`} />)}
      </>
    );
    case "dosa": return (
      <>
        <Plate />
        <g transform="rotate(-24 50 50)">
          <path d="M8 53h84l-5 13H13Z" fill="#3a0a1c" opacity=".16" />
          <path d="M6 44c0-6 4-8 9-8h70c5 0 9 2 9 8v9c0 6-4 9-9 9H15c-5 0-9-3-9-9Z" fill="#dc8f2e" />
          <path d="M8 43c1-4 4-5 8-5h68c4 0 7 1 8 5-26 5-58 5-84 0Z" fill="#f4bd62" />
          <path d="M20 53h26M56 51h22M34 57h30" stroke="#b56a1c" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx="93" cy="49" rx="4" ry="9" fill={a.fill} />
        </g>
        <Chutney x={34} y={25} c="#fbf6e6" /><Chutney x={68} y={76} c="#c23a1c" />
      </>
    );
    case "idli": return (
      <>
        <Plate />
        {[[36, 42], [60, 38], [47, 63]].map(([x, y]) => <g key={x}><circle cx={x + 1.500} cy={y + 2.500} r="14" fill="#3a0a1c" opacity=".15" /><circle cx={x} cy={y} r="14" fill="#fffdf6" /><circle cx={x} cy={y} r="9" fill="#f4eedd" /></g>)}
        <Chutney x={72} y={64} c="#d9772a" /><Leaf x={44} y={38} turn={30} />
      </>
    );
    case "vada": return (
      <>
        <Plate />
        {[[37, 38], [62, 44], [44, 64]].map(([x, y]) => <g key={x}><circle cx={x + 1.500} cy={y + 2.500} r="14.500" fill="#3a0a1c" opacity=".16" /><circle cx={x} cy={y} r="14.500" fill="#b86a22" /><path d={`M${x - 11} ${y - 3}a11 11 0 0 1 12-8`} stroke="#e8a456" strokeWidth="3" fill="none" strokeLinecap="round" /><circle cx={x} cy={y} r="4.500" fill="#eef1f3" /></g>)}
        <Chutney x={70} y={68} c="#fbf6e6" />
      </>
    );
    case "paratha": case "bhature": return (
      <>
        <Plate />
        <circle cx="46" cy="50" r="28" fill="#e2a957" /><circle cx="44" cy="48" r="25" fill="#f0c680" />
        {spots(7, (x, y) => <ellipse cx={x - 4} cy={y - 1} rx="4" ry="2.500" fill="#b56f28" opacity=".75" />)}
        {a.kind === "paratha" ? <><rect x="39" y="42" width="13" height="11" rx="2" fill="#fff0a8" /><Chutney x={74} y={68} c="#fbf6e6" /></> : <><circle cx="72" cy="66" r="16" fill="#b9c1c9" /><circle cx="72" cy="66" r="13" fill="#8a3f1a" />{[[67, 62], [76, 63], [71, 71], [79, 71]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="3.500" fill="#e0a357" />)}</>}
      </>
    );
    case "bun": return (
      <>
        <Plate />
        <rect x="24" y="30" width="54" height="50" rx="16" fill="#3a0a1c" opacity=".15" />
        <rect x="22" y="26" width="54" height="50" rx="16" fill="#c97b2d" /><rect x="22" y="24" width="54" height="40" rx="16" fill="#eaa851" />
        <path d="M24 60c10 8 40 8 50 0l1 7c-11 8-41 8-52 0Z" fill={a.fill} /><path d="M26 63l5 5 6-4 6 5 6-5 6 5 6-5 5 4 6-5" fill="none" stroke="#5fa53d" strokeWidth="3" strokeLinejoin="round" />
        <path d="M33 32c8-4 18-4 26-1" stroke="#ffd79a" strokeWidth="4" strokeLinecap="round" fill="none" />
      </>
    );
    case "pavbhaji": return (
      <>
        <Plate />
        <circle cx="40" cy="55" r="23" fill="#b9c1c9" /><circle cx="40" cy="55" r="19" fill="#cc4a1d" /><rect x="35" y="49" width="10" height="9" rx="2" fill="#fff0a8" /><Leaf x={27} y={62} turn={-20} />
        {[[59, 24], [67, 46]].map(([x, y]) => <g key={x}><rect x={x} y={y} width="21" height="21" rx="7" fill="#c97b2d" /><rect x={x} y={y - 1} width="21" height="17" rx="7" fill="#eeb05c" /></g>)}
      </>
    );
    case "roll": return (
      <>
        <Plate />
        {[-10, 14].map((dy) => <g key={dy} transform={`rotate(-28 50 50) translate(0 ${dy})`}><rect x="16" y="42" width="70" height="19" rx="9" fill="#3a0a1c" opacity=".15" /><rect x="14" y="39" width="70" height="19" rx="9" fill="#edbd76" /><path d="M14 48a9 9 0 0 1 9-9h22v19H23a9 9 0 0 1-9-10Z" fill="#fff" /><ellipse cx="82" cy="48.500" rx="5" ry="9" fill="#9c3d18" /><circle cx="82" cy="46" r="2.500" fill="#5fa53d" /></g>)}
      </>
    );
    case "fish": return (
      <>
        <Plate />
        <g transform="rotate(-18 50 50)"><path d="M16 54c12-22 40-24 56-4l14-11c-2 9-2 15 0 24L72 56c-16 18-44 17-56-2Z" fill="#c4641f" /><path d="M18 51c13-17 36-18 52-2-18-6-34-6-52 2Z" fill="#eb9a45" />{[36, 47, 58].map((x) => <path key={x} d={`M${x} 43l-4 20`} stroke="#7d3410" strokeWidth="3" strokeLinecap="round" />)}<circle cx="25" cy="51" r="2" fill="#3a0a1c" /></g>
        <circle cx="70" cy="72" r="9" fill="#ffd83d" /><path d="M70 64v16M62 72h16M64.500 66.500l11 11M75.500 66.500l-11 11" stroke="#fff6c4" strokeWidth="1.500" />
      </>
    );
    case "balls": return (
      <>
        <Plate rim="#b9c1c9" inner={a.syrup} />
        {[[37, 40], [61, 39], [50, 60], [71, 60], [30, 61]].map(([x, y]) => <g key={`${x}${y}`}><circle cx={x + 1.500} cy={y + 2.500} r="11.500" fill="#3a0a1c" opacity=".2" /><circle cx={x} cy={y} r="11.500" fill={a.ball} /><path d={`M${x - 7} ${y - 3}a8 8 0 0 1 7-5`} stroke="#fff" strokeOpacity=".6" strokeWidth="2.500" fill="none" strokeLinecap="round" /><circle cx={x + 1} cy={y + 1} r="3" fill={a.bits} /></g>)}
      </>
    );
    case "salad": return (
      <>
        <Plate rim="#8d4a2b" inner={a.base} />
        {SPOTS.map(([x, y], i) => <Leaf key={i} x={x - 6} y={y + 4} turn={i * 70} />)}
        {spots(7, (x, y, i) => <rect x={x - 5} y={y - 5} width="10" height="9" rx="2.500" fill={i % 3 === 1 ? "#d5371f" : a.bits} transform={`rotate(${i * 40} ${x} ${y})`} />)}
      </>
    );
    case "slab": return (
      <>
        <Plate rim="#f08fa5" inner="#ffe3e8" />
        {[[26, 32], [50, 44]].map(([x, y]) => <g key={x}><path d={`M${x} ${y + 6}h28v22h-28z`} fill={a.side} /><rect x={x} y={y} width="28" height="22" rx="3" fill={a.top} />{[[6, 6], [18, 5], [11, 14], [22, 15]].map(([dx, dy]) => <ellipse key={dx} cx={x + dx} cy={y + dy} rx="3" ry="2" fill={a.nuts} />)}</g>)}
      </>
    );
    case "thali": return (
      <>
        <Plate />
        <circle cx="50" cy="50" r="12" fill="#fffdf6" />
        {[["#cc4a1d", 0], ["#e6b84a", 72], ["#4f8f33", 144], ["#fbf6e6", 216], ["#8a3a17", 288]].map(([c, turn]) => <g key={turn} transform={`rotate(${turn} 50 50)`}><circle cx="50" cy="26" r="10" fill="#b9c1c9" /><circle cx="50" cy="26" r="8" fill={c as string} /></g>)}
      </>
    );
  }
}

const artFor = (name: string) => MENU.find(([pattern]) => pattern.test(name))?.[1] ?? FALLBACK;

export function DishArt({ name, size = 56 }: { name: string; size?: number }) {
  return <svg className="dish-art" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">{drawing(artFor(name))}</svg>;
}

/** The big picture: a steel thali on a banana leaf. */
export function Thali() {
  const bowls: [string, number, number, number][] = [
    ["Paneer Butter Masala", 178, 108, 1.150], ["Dal Makhani", 296, 116, 1.050], ["Gulab Jamun", 372, 206, 1], ["Rasmalai", 356, 322, 0.950], ["Kadai Paneer", 92, 200, 1.050],
  ];
  return (
    <svg className="thali" viewBox="0 0 560 560" aria-hidden="true">
      <clipPath id="leaf"><path d="M-40 300C60 90 420 40 640 250 480 500 120 540-40 300Z" /></clipPath>
      <g transform="rotate(-20 280 280)">
        <path d="M-40 300C60 90 420 40 640 250 480 500 120 540-40 300Z" fill="#2c7a3f" />
        <path d="M-40 300C120 210 440 190 640 250 480 500 120 540-40 300Z" fill="#23683a" />
        <path d="M-40 300C160 240 440 225 640 250" stroke="#7fbf5c" strokeWidth="7" fill="none" />
        <g clipPath="url(#leaf)">{Array.from({ length: 13 }, (_, i) => <path key={i} d={`M${20 + i * 46} ${284 - Math.sin(i / 4) * 34}q-18-60 6-120M${20 + i * 46} ${284 - Math.sin(i / 4) * 34}q-10 70 20 130`} stroke="#4c9950" strokeWidth="2.500" fill="none" opacity=".7" />)}</g>
      </g>
      <ellipse cx="300" cy="312" rx="222" ry="218" fill="#3a0a1c" opacity=".28" />
      <circle cx="284" cy="284" r="220" fill="#b4bcc5" /><circle cx="284" cy="284" r="211" fill="#e4e8ec" /><circle cx="284" cy="284" r="196" fill="#cbd2d9" /><circle cx="286" cy="287" r="192" fill="#dfe4e8" />
      <path d="M92 214A206 206 0 0 1 300 78" stroke="#fff" strokeWidth="7" strokeLinecap="round" fill="none" opacity=".85" />
      {bowls.map(([name, x, y, s]) => <g key={name} transform={`translate(${x} ${y}) scale(${s})`}>{drawing(artFor(name))}</g>)}
      <g transform="translate(196 208) scale(1.750)">
        <path d="M22 54c-2-16 12-29 28-29s31 10 29 28c-1 15-14 23-29 23S24 68 22 54Z" fill="#3a0a1c" opacity=".14" transform="translate(3 4)" />
        <path d="M22 54c-2-16 12-29 28-29s31 10 29 28c-1 15-14 23-29 23S24 68 22 54Z" fill="#f4c45f" />
        {SPOTS.map(([x, y], i) => <path key={i} d={`M${x - 4} ${y + 5}l6-3M${x + 5} ${y - 4}l4 4`} stroke="#fffaf0" strokeWidth="2.200" strokeLinecap="round" />)}
        {spots(5, (x, y, i) => <rect x={x - 4} y={y - 3} width="9" height="7" rx="3" fill={i % 2 ? "#4f8f33" : "#b8501c"} transform={`rotate(${i * 50} ${x} ${y})`} />)}
        <Leaf x={49} y={42} turn={-20} />
      </g>
      <g transform="translate(116 306) rotate(-12)">
        <circle cx="70" cy="68" r="62" fill="#3a0a1c" opacity=".16" /><circle cx="64" cy="60" r="62" fill="#dca050" /><circle cx="61" cy="56" r="56" fill="#f2cc8a" />
        {[[40, 34], [82, 42], [60, 66], [32, 74], [88, 80], [62, 96], [58, 26]].map(([x, y]) => <ellipse key={`${x}${y}`} cx={x} cy={y} rx="8" ry="5" fill="#b56f28" opacity=".7" />)}
      </g>
      <path d="M292 446q40 20 74-8" stroke="#c4201b" strokeWidth="13" strokeLinecap="round" fill="none" /><path d="M364 440q12-2 17-14" stroke="#2c7a3f" strokeWidth="6" strokeLinecap="round" fill="none" />
    </svg>
  );
}

/** The rider for live tracking. */
export function Scooter() {
  return (
    <svg className="scooter" viewBox="0 0 96 80" aria-hidden="true">
      <rect x="6" y="20" width="27" height="25" rx="4" fill="#c4201b" /><path d="M6 24a4 4 0 0 1 4-4h19a4 4 0 0 1 4 4v4H6Z" fill="#e8483a" />
      <path d="M38 27c0-7 14-7 15 0l3 14 10 2v6H47c-5 0-9-3-9-8Z" fill="#2c7a3f" /><circle cx="47" cy="14" r="9" fill="#3a0a1c" /><path d="M48 14h9a8 8 0 0 1-8 6Z" fill="#e8b48c" />
      <path d="M54 28l14 4" stroke="#e8b48c" strokeWidth="5" strokeLinecap="round" /><path d="M8 48h38c4 0 5 10 10 10h10L70 30h7l6 28" fill="none" stroke="#ffc629" strokeWidth="8" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M8 46h34c4 0 6 12 12 12H16C10 58 8 52 8 46Z" fill="#ffc629" /><path d="M66 29h12" stroke="#3a0a1c" strokeWidth="4" strokeLinecap="round" />
      {[22, 80].map((x) => <g key={x}><circle cx={x} cy="64" r="11" fill="#3a0a1c" /><circle cx={x} cy="64" r="5" fill="#dfe4e8" /></g>)}
    </svg>
  );
}
