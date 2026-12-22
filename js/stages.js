// ステージの一覧。ステージを増やすときは、ここに1つ足す（maps は階ごとのマップの JSON。1階から順に）。
// ゲームの名前。変えるときはここ（ページの題名は index.html の <title>）
export const GAME_TITLE = '迷い人';
export const STAGES = [
  { id: 'haikou', name: '廃校', sub: '夜の小学校', maps: ['data/school-1f.json', 'data/school-2f.json'], ready: true },
  { id: 'soon1', name: '？？？', sub: '準備中', ready: false },
  { id: 'soon2', name: '？？？', sub: '準備中', ready: false },
];
