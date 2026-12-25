import {
  categoryAliases,
  codePointsOf,
  formatCodePoint,
  type CharacterItem,
  type SpecialSymbolCategoryId,
} from './categories';

/** 常用符号的中文名称、拼音与用途别名，补足纯英文数据集的检索盲区。 */
const KEYWORDS: Record<string, string> = {
  '∞': '无穷 无限 wuqiong infinity',
  π: '圆周率 pai pi yuanzhoulv',
  α: '阿尔法 alpha a er fa',
  β: '贝塔 beta bei ta',
  γ: '伽马 gamma ga ma',
  δ: '德尔塔 delta de er ta',
  Δ: '大写德尔塔 变化量 delta',
  ε: '艾普西龙 epsilon',
  θ: '西塔 theta',
  λ: '兰姆达 lambda',
  μ: '缪 mu 微米',
  σ: '西格玛 sigma 标准差',
  Σ: '大写西格玛 sigma',
  φ: '斐 fai phi',
  Ω: '欧米茄 omega 电阻',
  ω: '欧米茄小写 omega',
  '±': '正负号 zhengfu plus minus',
  '×': '乘号 乘以 cheng multiply times',
  '÷': '除号 除以 chu divide',
  '≈': '约等于 yuedengyu almost equal',
  '≠': '不等于 budengyu not equal',
  '≤': '小于等于 xiaoyudengyu less equal',
  '≥': '大于等于 dayudengyu greater equal',
  '√': '根号 平方根 genhao square root',
  '∑': '求和 qiuxiang sigma sum',
  '∏': '连乘 product chengji',
  '∫': '积分 jifen integral',
  '∂': '偏微分 pianweifen partial',
  '∇': '梯度 纳布拉 nabla gradient',
  '∈': '属于 shuyu belongs element of',
  '∉': '不属于 not belongs',
  '∩': '交集 jiaoji intersection',
  '∪': '并集 bingji union',
  '∅': '空集 kongji empty set',
  '⊂': '子集 ziji subset',
  '⊆': '子集等于 subseteq',
  '∴': '所以 suoyi therefore',
  '∵': '因为 yinwei because',
  '°': '度 角度 温度 du degree angle',
  '′': '分 英尺 fen prime feet',
  '″': '秒 英寸 miao inch second',
  '‰': '千分号 qianfenhao permille',
  '℃': '摄氏度 sheshidu celsius temperature',
  '℉': '华氏度 huashidu fahrenheit',
  '²': '平方 上标2 pingfang superscript two',
  '³': '立方 上标3 lifang superscript three',
  '¹': '上标1 superscript one',
  '₀': '下标0 subscript zero',
  '₁': '下标1 subscript one',
  '₂': '下标2 subscript two',
  '©': '版权 banquan copyright',
  '®': '注册商标 zhuce shangbiao registered trademark',
  '™': '商标 shangbiao trademark',
  '§': '章节符号 zhangjie section',
  '¶': '段落符号 duanluo pilcrow',
  '※': '参考标记 asterism',
  '•': '圆点 项目符号 yuan dian bullet',
  '·': '间隔点 jiangedian middle dot',
  '…': '省略号 shenglvehao ellipsis',
  '—': '破折号 pozhehao em dash',
  '–': '短横线 en dash',
  '「': '左引号 日式引号 yinhao corner bracket',
  '」': '右引号 日式引号 yinhao corner bracket',
  '【': '左方头括号 fangkuohao bracket',
  '】': '右方头括号 fangkuohao bracket',
  '《': '左书名号 shuminghao book title',
  '》': '右书名号 shuminghao book title',
  $: '美元 美金 meiyuan dollar',
  '€': '欧元 ouyuan euro',
  '£': '英镑 yingbang pound',
  '¥': '人民币 日元 renminbi yuan yen',
  '￥': '全角人民币 quanjiao renminbi yuan',
  '₿': '比特币 bitebi bitcoin',
  '₩': '韩元 朝鲜圆 hanwon won',
  '₽': '卢布 lubu ruble',
  '₹': '印度卢比 lubi rupee',
  '¢': '美分 meifen cent',
  '←': '左箭头 向左 zuo jiantou left arrow',
  '→': '右箭头 向右 you jiantou right arrow',
  '↑': '上箭头 向上 shang jiantou up arrow',
  '↓': '下箭头 向下 xia jiantou down arrow',
  '↔': '双向箭头 zuoyou shuangxiang left right arrow',
  '⇐': '左上双线箭头 double left arrow',
  '⇒': '右双线箭头 推出 shuangxian tui chu double right arrow',
  '⇔': '等价 双向双线箭头 iff double arrow',
  '➜': '粗右箭头 bold right arrow',
  '➤': '三角箭头 triangle arrow',
  '✓': '对勾 正确 勾选 duigou check mark',
  '✔': '粗对勾 heavy check mark',
  '✗': '叉号 错误 chahao cross mark',
  '✘': '粗叉号 heavy cross',
  '★': '实心五角星 wujiaoxing star',
  '☆': '空心五角星 wujiaoxing star outline',
  '●': '实心圆点 shixinyuan circle black',
  '○': '空心圆点 white circle',
  '■': '实心方块 square black',
  '□': '空心方块 square white',
  '◆': '实心菱形 lingxing diamond',
  '◇': '空心菱形 diamond white',
  '▲': '上三角 triangle up',
  '▼': '下三角 triangle down',
  '♥': '红心 爱心 hongxin heart',
  '❤': '红心 爱心 hongxin heart',
  '❤️': '红心 爱心 hongxin red heart',
  '♡': '空心心形 kongxin heart outline',
  '♠': '黑桃 heitao spade',
  '♣': '梅花 meihua club',
  '♦': '方块 fangkuai diamond card',
  '☀': '太阳 taiyang sun sunny',
  '☁': '云朵 yunduo cloud',
  '☂': '雨伞 yusan umbrella',
  '☃': '雪人 xueren snowman',
  '♪': '音符 yinfu music note',
  '♫': '双音符 beamed notes music',
  '☺': '笑脸 smiley face',
  '☹': '哭脸 frowning face',
  '⚠': '警告 jinggao warning',
  '⚡': '闪电 shandian lightning high voltage',
  '☮': '和平 peace',
  '✝': '十字架 cross',
  '☯': '阴阳 太极 yinyang taiji',
};

export interface IndexedSymbol {
  item: CharacterItem;
  category: SpecialSymbolCategoryId;
  value: string;
  name: string;
  codepoints: string[];
  canonicalCode: string;
  html: string;
  extra: string;
  categoryText: string;
}

export function buildIndex(
  category: SpecialSymbolCategoryId,
  items: readonly CharacterItem[],
): IndexedSymbol[] {
  const categoryText =
    `${categoryLabelsText(category)} ${categoryAliases[category]} ${category}`.toLowerCase();
  return items.map((item) => {
    const cps = codePointsOf(item.value).map((cp) => cp.toString(16).toLowerCase());
    return {
      item,
      category,
      value: item.value,
      name: item.name.toLowerCase(),
      codepoints: item.unicode
        .toLowerCase()
        .split(/\s+/)
        .map((part) => part.replace(/^u\+/, ''))
        .concat(cps.map((cp) => cp.replace(/^0+/, '') || '0')),
      canonicalCode: formatCodePoint(item.value).toLowerCase(),
      html: item.html.toLowerCase(),
      extra: (KEYWORDS[item.value] ?? '').toLowerCase(),
      categoryText,
    };
  });
}

function categoryLabelsText(id: SpecialSymbolCategoryId) {
  const map: Record<SpecialSymbolCategoryId, string> = {
    Popular: '常用',
    Letters: '字母',
    Punctuation: '标点',
    Math: '数学',
    Numbers: '数字序号',
    Currency: '货币',
    Symbols: '符号',
    Hieroglyphs: '象形字符',
    Arrows: '箭头',
    Emoji: '表情 emoji',
  };
  return map[id];
}

/** 跨分类/单分类检索：匹配本体、英文名、中文/拼音别名、U+码点与 HTML 实体。 */
export function filterSymbols(
  index: IndexedSymbol[],
  query: string,
  options: { category?: SpecialSymbolCategoryId | 'all'; limit?: number } = {},
): IndexedSymbol[] {
  const limit = options.limit ?? 800;
  const cat = options.category ?? 'all';
  const raw = query.trim().toLowerCase();
  const inCategory = index.filter((entry) => cat === 'all' || entry.category === cat);
  if (!raw) return inCategory.slice(0, limit);

  const cpQuery = raw
    .replace(/^u\+/, '')
    .replace(/^0x/, '')
    .replace(/^\\u\{?/, '')
    .replace(/\}$/, '')
    .trim();
  const isHexQuery = /^[\da-f]{1,6}$/.test(cpQuery);
  const htmlQuery = raw.replace(/^&/, '').replace(/;$/, '');

  const scored: { entry: IndexedSymbol; rank: number }[] = [];
  for (const entry of inCategory) {
    let rank = -1;
    if (entry.value === raw) rank = 0;
    else if (
      isHexQuery &&
      (entry.codepoints.includes(cpQuery) ||
        entry.canonicalCode.includes(`u+${cpQuery.padStart(4, '0')}`))
    )
      rank = 0;
    else if (
      entry.html &&
      (entry.html === `&${htmlQuery};` ||
        entry.html === raw ||
        entry.html.slice(1, -1) === htmlQuery)
    )
      rank = 0;
    else if (entry.value.includes(raw)) rank = 1;
    else if (entry.name.startsWith(raw) || entry.extra.split(/\s+/).includes(raw)) rank = 2;
    else if (entry.name.includes(raw) || (entry.extra && entry.extra.includes(raw))) rank = 3;
    else if (entry.canonicalCode.includes(raw) || (entry.html && entry.html.includes(raw)))
      rank = 4;
    else if (entry.categoryText.includes(raw)) rank = 5;
    if (rank >= 0) scored.push({ entry, rank });
    if (scored.length >= limit * 4) break;
  }
  return scored
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit)
    .map((s) => s.entry);
}
