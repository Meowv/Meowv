import { poetry } from './poetry';
import { woodenFish } from './woodenFish';
import { calculator } from './calculator';
import { calendar } from './calendar';
import { clock } from './clock';
import { countdown } from './countdown';
import { stickyNote } from './stickyNote';
import { weather } from './weather';
import { weiboHot } from './weiboHot';
import { radioWidget } from './radio';
import { musicWidget } from './music';

/** 窗口宿主、图库与配置面板的通用文案，不属于任何单个组件。 */
const host = {
  'widget.cardLoading': '正在加载小组件…',
  'widget.cardLoadFailed': '小组件加载失败',
  'widget.editWidget': '编辑组件',
  'widget.deleteWidget': '移除组件',
  'widget.unknownType': '未知组件类型',
  'widget.config.invalidDate': '请选择有效日期和时间。',
  'widget.config.title': '组件设置',
  'widget.config.none': '该组件没有可配置项',
  'widget.gallery.size': '布局',
  'widget.gallery.search': '搜索小组件',
  'widget.gallery.noResults': '没有匹配的小组件',
  'widget.gallery.add': '添加{name}（{size}）',
  'widget.gallery.added': '已添加{name}（{size}）',
  'widget.gallery.full': '桌面空间已满，请先移除一些项目',
  'widget.gallery.sampleEvent': '下次旅行',
  'widget.gallery.sampleWeather': '大雾',
  'widget.gallery.sampleCity': '武昌区',
  'widget.gallery.sampleVideo': '城市漫步',
  'widget.gallery.sampleTopic': '周末去哪里走走',
  'widget.gallery.sampleConcert': '秋日音乐会现场',
  'widget.gallery.sampleNightRun': '夜跑路线推荐',
  'widget.gallery.sampleTravelGuide': '周末旅行攻略',
  'widget.gallery.sampleFoodMap': '街头美食地图',
  'widget.gallery.samplePanda': '大熊猫日常',
  'widget.gallery.sampleMoon': '今晚的月亮',
  'widget.gallery.sampleDrama': '新剧开播讨论',
  'widget.gallery.sampleTech': '新能源汽车',
  'widget.gallery.sampleBook': '本周书单推荐',
  'widget.gallery.sampleForecast': '明日天气提醒',
};

export const widgets = {
  'widget.camera': '摄像头',
  'widget.camera.connecting': '正在连接...',
  'widget.camera.open': '打开摄像头',
  'widget.camera.access': '暂无观看权限',
  'widget.camera.login': '登录后查看',
  'widget.camera.busy': '应用正在播放',
  'widget.booksContinue': '继续阅读',
  'widget.booksContinue.sample': '山间来信',
  'widget.booksContinue.open': '打开阅读',
  'widget.booksContinue.reselect': '重新选择',
  ...host,
  ...clock,
  ...calendar,
  ...countdown,
  ...weather,
  ...stickyNote,
  ...calculator,
  ...woodenFish,
  ...poetry,
  ...weiboHot,
  ...radioWidget,
  ...musicWidget,
};
