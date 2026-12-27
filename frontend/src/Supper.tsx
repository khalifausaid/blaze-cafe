// An original overhead pizza illustration. Seeds keep the toppings stable on cart updates.
const grain = (i: number) => Math.abs(Math.sin(i * 83.27 + 17) * 923.7) % 1;
const point = (i: number, radius: number) => {
  const a = i * 2.39996;
  return [250 + radius * Math.cos(a), 250 + radius * Math.sin(a)];
};

function Pizza() {
  return (
    <svg viewBox="0 0 500 500" aria-hidden="true" className="pie">
      <defs>
        <radialGradient id="dough">
          <stop offset=".8" stopColor="#aa461b" />
          <stop offset=".91" stopColor="#ffba56" />
          <stop offset=".96" stopColor="#ed8636" />
          <stop offset="1" stopColor="#923510" />
        </radialGradient>
        <radialGradient id="cheese">
          <stop stopColor="#fff1a0" />
          <stop offset=".84" stopColor="#ffc64c" />
          <stop offset="1" stopColor="#ff8421" />
        </radialGradient>
        <linearGradient id="tomato" x2=".2" y2="1">
          <stop stopColor="#fe5734" /><stop offset="1" stopColor="#ae1e0a" />
        </linearGradient>
        <g id="leaf">
          <path d="M0 0 Q-38 -20 0 -57 Q37 -23 0 0" fill="#32632b" />
          <path d="M0 0 Q-38 -20 0 -57" fill="#80aa33" />
          <path d="M0 3 V-46 M0 -24 l10 -10 M0 -15 l-10 -9" stroke="#bdd767" strokeWidth="1.6" fill="none" />
        </g>
        <g id="slice">
          <circle r="32" cy="3" fill="#a83514"/>
          <circle r="31" fill="url(#tomato)" stroke="#ec3812" strokeWidth="2"/>
          {[0,120,240].map(a => <g key={a} transform={`rotate(${a})`}>
            <path d="M0 -4 L-19 -16 Q0 -34 19 -16Z" fill="#a6200c"/>
            <path d="M-7 -13 l-2 -4 M3 -14 l2 -5" stroke="#ffb049" strokeLinecap="round" strokeWidth="3" />
          </g>)}
        </g>
      </defs>
      <circle cx="250" cy="250" r="246" fill="url(#dough)" />
      <circle cx="250" cy="250" r="216" fill="#d83a0c" />
      <circle cx="250" cy="250" r="206" fill="url(#cheese)" />
      {Array.from({length: 245}, (_, i) => {
        const [x,y] = point(i, i < 100 ? 217 + grain(i)*22 : Math.sqrt(grain(i))*200);
        return <ellipse key={i} cx={x} cy={y} rx={2+grain(i+6)*8} ry={2+grain(i+4)*5}
          fill={i < 100 ? '#76260c' : i%2 ? '#e54c13' : '#fffcd5'} opacity={0.2+grain(i+2)*0.65} />;
      })}
      {Array.from({length: 12}, (_, i) => {
        const [x,y] = point(i, 49 * Math.sqrt(i+1));
        return <g key={i} transform={`translate(${x} ${y}) rotate(${i*82})`}>
          <ellipse cx="26" cy="22" rx="38" ry="26" fill="#fff1b6" />
          <use href="#slice" />
          <circle cx="36" cy="-24" r="9" stroke="#422314" strokeWidth="7" fill="none" />
        </g>;
      })}
      {[0,45,90,135].map(a => <path key={a} d="M5 250 H495" stroke="#752813" strokeWidth="3" opacity=".6" transform={`rotate(${a} 250 250)`} />)}
      {Array.from({length: 9}, (_, i) => {
        const [x,y] = point(i+5, i ? 65+grain(i)*100 : 12);
        return <use key={i} href="#leaf" transform={`translate(${x} ${y}) rotate(${i*72})`} />;
      })}
    </svg>
  );
}

export function Supper() {
  return (
    <div className="supper" aria-hidden="true">
      <div className="supper-board">
        <div className="crust" />
        <Pizza />
      </div>
      <i className="spark">✦</i><i className="spark second">✦</i>
    </div>
  );
}

export function CafeCup() {
  return <div className="cup-scene" aria-hidden="true">
    <div className="saucer"><div className="cup"><span>♥</span></div></div>
    <i /><i /><i />
  </div>;
}
