import { host } from './host';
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
import { cameraWidget } from './camera';
import { booksContinue } from './booksContinue';

export const widgets = {
  ...host,
  ...cameraWidget,
  ...booksContinue,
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
