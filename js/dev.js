// 開発者モード：見え方を確かめるための道具。PC は P キー（または🛠）、スマホは🛠ボタンで開く。
// あとで怪異やイベントが増えたら、main.js などから dev.toggle(...) / dev.action(...) で足していけばよい。
export function createDev(root, onOpenChange) {
  const flags = {};            // ほかのファイルが読むスイッチ（flags.monsters など）
  const groups = new Map();    // 見出し → 項目の配列
  let open = false;

  const panel = document.createElement('div');
  panel.id = 'dev';
  root.appendChild(panel);

  function add(group, item) {
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(item);
    if (open) render();
  }
  // ON/OFF のスイッチ
  function toggle(group, label, get, set, note) { add(group, { kind: 'toggle', label, get, set, note }); }
  // 押すと何かが起きるボタン
  function action(group, label, fn, note) { add(group, { kind: 'action', label, fn, note }); }
  // いくつかの中から選ぶ（押すたびに次へ）
  function cycle(group, label, values, get, set) { add(group, { kind: 'cycle', label, values, get, set }); }

  function render() {
    let i = 0;
    const items = [];
    let html = '<div class="dh"><b>開発者モード</b><span id="devClose">閉じる ✕</span></div>';
    for (const [g, list] of groups) {
      html += `<h4>${g}</h4><div class="dg">`;
      for (const it of list) {
        const id = 'dv' + i++;
        items.push([id, it]);
        let txt = it.label, cls = '';
        if (it.kind === 'toggle') { const on = !!it.get(); txt += on ? '：ON' : '：OFF'; cls = on ? 'on' : ''; }
        if (it.kind === 'cycle') txt += '：' + it.get();
        html += `<button id="${id}" class="${cls}">${txt}${it.note ? `<small>${it.note}</small>` : ''}</button>`;
      }
      html += '</div>';
    }
    panel.innerHTML = html;
    for (const [id, it] of items) {
      document.getElementById(id).addEventListener('click', (e) => {
        e.stopPropagation();
        if (it.kind === 'toggle') it.set(!it.get());
        else if (it.kind === 'cycle') { const v = it.values, k = v.indexOf(it.get()); it.set(v[(k + 1) % v.length]); }
        else it.fn();
        render();
      });
    }
    document.getElementById('devClose').addEventListener('click', (e) => { e.stopPropagation(); setOpen(false); });
  }
  function setOpen(v) {
    open = v;
    panel.style.display = v ? 'block' : 'none';
    if (v) render();
    onOpenChange?.(v);
  }
  panel.addEventListener('pointerdown', (e) => e.stopPropagation());
  return { flags, toggle, action, cycle, setOpen, isOpen: () => open, render };
}
