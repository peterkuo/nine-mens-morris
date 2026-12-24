'use strict';

// Curated Nine Men's Morris classic games, openings, tactics & endgames for Study Mode.
// All FENs and move sequences are verified legal by tests/nmm.test.mjs.
const NmmClassics = (() => {
  const CATEGORIES = ['all', 'openings', 'tactics', 'endgames'];

  const ITEMS = [
    {
      id: 'cross-opening',
      cat: 'openings',
      title: {
        en: 'Four-Way Cross Opening',
        'zh-TW': '中環十字爭奪戰',
        'zh-CN': '中环十字争夺战'
      },
      note: {
        en: 'Both sides contest the four 4-way intersections (d6, f4, d2, b4) that dominate mobility and double-mill potential.',
        'zh-TW': '雙方搶佔中環四個十字交叉點（d6、f4、d2、b4），爭取最大機動性與雙三連線潛力。',
        'zh-CN': '双方抢占中环四个十字交叉点（d6、f4、d2、b4），争取最大机动性与双三连线潜力。'
      },
      fen: null,
      rules: { flying: true, drawLimit: 50 },
      moves: ['d6', 'f4', 'd2', 'b4', 'f6', 'b6', 'f2', 'd7', 'b2×b6', 'd1', 'e4', 'c4', 'd5', 'd3', 'e5', 'c3', 'c5×d7', 'e3×f6']
    },
    {
      id: 'double-mill-trap',
      cat: 'openings',
      title: {
        en: 'Placement Double-Threat Fork',
        'zh-TW': '佈子期雙三連線陷阱',
        'zh-CN': '布子期双三连线陷阱'
      },
      note: {
        en: 'White builds an L-shaped double threat on b6/f6 and d6/f4; Black cannot block both mills at once.',
        'zh-TW': '白方佈出 L 型雙威脅，同時瞄準兩條三連線，黑方顧此失彼，白方順勢成三吃子奪勢。',
        'zh-CN': '白方布出 L 型双威胁，同时瞄准两条三连线，黑方顾此失彼，白方顺势成三吃子夺势。'
      },
      fen: null,
      rules: { flying: true, drawLimit: 50 },
      moves: ['d6', 'b4', 'f4', 'd2', 'f6', 'b6', 'd5', 'd7', 'f2×b6', 'g4', 'b2', 'a4', 'd3', 'c4×b2', 'e4', 'a7', 'c5', 'g7×c5']
    },
    {
      id: 'windmill-classic',
      cat: 'tactics',
      title: {
        en: 'The Classic Windmill (Running Mill)',
        'zh-TW': '經典「風車」雙成三連殺',
        'zh-CN': '经典「风车」双成三连杀'
      },
      note: {
        en: 'White oscillates d6 ↔ d5: every single turn closes a mill and captures a Black stone!',
        'zh-TW': '白方在 d6 與 d5 之間來回滑動，每一手開一三、成一三，如風車般連續吃光對手棋子。',
        'zh-CN': '白方在 d6 与 d5 之间来回滑动，每一手开一三、成一三，如风车般连续吃光对手棋子。'
      },
      // W: b6(8), d6(9), f6(10), c5(16), e5(18) -> 5 stones; B: g4(3), g1(4), d1(5), a1(6), a4(7) -> 5 stones
      fen: '...BBBBBWWW.....W.W..... w 0 0 0 1 f1d50',
      rules: { flying: true, drawLimit: 50 },
      moves: ['d6-d5×g4', 'a4-b4', 'd5-d6×b4', 'a1-a4', 'd6-d5×a4']
    },
    {
      id: 'blockade-mate',
      cat: 'tactics',
      title: {
        en: 'Total Blockade (No Legal Moves)',
        'zh-TW': '鐵桶困斃：無子可動絕殺',
        'zh-CN': '铁桶困毙：无子可动绝杀'
      },
      note: {
        en: 'Even with 4 stones on the board, Black loses immediately when White seals the last escape square!',
        'zh-TW': '黑方盤面仍有 4 子，但白方一步封鎖最後出口（g4），黑方全軍動彈不得直接判負。',
        'zh-CN': '黑方盘面仍有 4 子，但白方一步封锁最后出口（g4），黑方全军动弹不得直接判负。'
      },
      // B: a7(0), d7(1), g7(2), d6(9) -> 4 stones. Neighbors of B: a4(7), g4(3), b6(8), f6(10), d5(17)
      // W: a4(7), b6(8), f6(10), d5(17), g1(4) -> moving g1-g4 seals all 4 Black stones!
      fen: 'BBB.W..WWBW......W...... w 0 0 0 1 f1d50',
      rules: { flying: true, drawLimit: 50 },
      moves: ['g1-g4']
    },
    {
      id: 'flying-rescue',
      cat: 'endgames',
      title: {
        en: 'Three-Stone Flying Counterattack',
        'zh-TW': '三子飛天逆轉成三',
        'zh-CN': '三子飞天逆转成三'
      },
      note: {
        en: 'Down to 3 stones, White uses flying freedom to leap across the board, complete a mill, and win.',
        'zh-TW': '白方僅剩 3 子啟動「飛子」特權，跨越棋盤一步成三並吃掉黑方關鍵棋子逆轉勝局。',
        'zh-CN': '白方仅剩 3 子启动「飞子」特权，跨越棋盘一步成三并吃掉黑方关键棋子逆转胜局。'
      },
      // W: a7(0), d7(1), g1(4) -> 3 stones (flying!); B: a1(6), d1(5), b4(15) -> 3 stones
      fen: 'WW..WBB........B........ w 0 0 0 1 f1d50',
      rules: { flying: true, drawLimit: 50 },
      moves: ['g1-g7×b4']
    },
    {
      id: 'no-flying-squeeze',
      cat: 'endgames',
      title: {
        en: 'No-Flying Variant Endgame',
        'zh-TW': '無飛子變體殘局對攻',
        'zh-CN': '无飞子变体残局对攻'
      },
      note: {
        en: 'With flying disabled, 3 stones must still slide along lines—making corner geometry and trapping decisive.',
        'zh-TW': '關閉飛子規則後，剩 3 子仍須沿線移動，控制中線與角點將成為勝負關鍵。',
        'zh-CN': '关闭飞子规则后，剩 3 子仍须沿线移动，控制中线与角点将成为胜负关键。'
      },
      // W: d7(1), f6(10), d5(17), a4(7); B: a7(0), g7(2), b6(8), d6(9) -> flying off
      fen: 'BWB....WBBW......W...... w 0 0 0 1 f0d50',
      rules: { flying: false, drawLimit: 50 },
      moves: ['a4-a1', 'g7-g4', 'd5-e5']
    },
    {
      id: 'mill-shield-rule',
      cat: 'tactics',
      title: {
        en: 'Protected Mill & Target Selection',
        'zh-TW': '成三保護規則與吃子抉擇',
        'zh-CN': '成三保护规则与吃子抉择'
      },
      note: {
        en: 'Black has a completed mill on a1-d1-g1; White must capture the exposed stone at f4 instead.',
        'zh-TW': '黑方底線 a1-d1-g1 已成三受保護，白方成三時必須移除未成三的 f4，切斷黑方反擊。',
        'zh-CN': '黑方底线 a1-d1-g1 已成三受保护，白方成三时必须移除未成三的 f4，切断黑方反击。'
      },
      // W: a7(0), d7(1), g4(3), b6(8); B: g1(4), d1(5), a1(6), f4(11)
      fen: 'WW.WBBBW...B............ w 0 0 0 1 f1d50',
      rules: { flying: true, drawLimit: 50 },
      moves: ['g4-g7×f4']
    },
    {
      id: 'all-in-mill-break',
      cat: 'tactics',
      title: {
        en: 'Breaking an All-Mill Defense',
        'zh-TW': '全員成三時的破陣特例',
        'zh-CN': '全员成三时的破阵特例'
      },
      note: {
        en: 'All three of Black’s stones form a mill, so White is legally allowed to break it and win immediately!',
        'zh-TW': '黑方僅存的 3 子全在三連線內，依規則此時白方可破例任選拆除，直接讓對手剩 2 子獲勝。',
        'zh-CN': '黑方仅存的 3 子全在三连线内，依规则此时白方可破例任选拆除，直接让对手剩 2 子获胜。'
      },
      // W: a7(0), d7(1), g4(3), d5(17); B: g1(4), d1(5), a1(6)
      fen: 'WW.WBBB..........W...... w 0 0 0 1 f1d50',
      rules: { flying: true, drawLimit: 50 },
      moves: ['g4-g7×d1']
    }
  ];

  function getTitle(item, lang) {
    if (!item || !item.title) return '';
    return item.title[lang] || (lang === 'zh-CN' ? item.title['zh-CN'] : null) ||
      (lang && lang.startsWith('zh') ? item.title['zh-TW'] : null) || item.title.en;
  }

  function getNote(item, lang) {
    if (!item || !item.note) return '';
    return item.note[lang] || (lang === 'zh-CN' ? item.note['zh-CN'] : null) ||
      (lang && lang.startsWith('zh') ? item.note['zh-TW'] : null) || item.note.en;
  }

  return {
    CATEGORIES,
    ITEMS,
    getTitle,
    getNote
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = NmmClassics;
}
