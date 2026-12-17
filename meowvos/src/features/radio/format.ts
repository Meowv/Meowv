import type { Translate } from '@/i18n';
import { countryName, type RadioStation } from './services/directory';

export function stationSubtitle(station: RadioStation, language = 'zh', unknownCodec = '') {
  const region = station.countryCode ? countryName(station.countryCode, language) : '';
  const codec = station.codec?.trim();
  const format = codec && codec.toUpperCase() !== 'UNKNOWN' ? codec : unknownCodec;
  const hls = station.isHls && !/hls/i.test(format) ? 'HLS' : '';
  const bitrate = station.bitrate ? `${station.bitrate} kbps` : '';
  return [region, format, hls, bitrate].filter(Boolean).join(' · ');
}

export interface StationRow {
  station: RadioStation;
  subtitle: string;
  label: string;
}

/** 同名不代表同一电台。只区分展示，不合并条目或暴露直播地址。 */
export function stationRows(
  stations: readonly RadioStation[],
  language: string,
  t: Translate,
): StationRow[] {
  const nameCounts = new Map<string, number>();
  const names = stations.map((station) => {
    const name = station.name.normalize('NFKC').trim().toLowerCase();
    nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
    return name;
  });
  const counts = new Map<string, number>();
  const rows = stations.map((station, index) => {
    const name = names[index]!;
    const duplicate = nameCounts.get(name)! > 1;
    const subtitle = stationSubtitle(station, language, duplicate ? t('radio.codecUnknown') : '');
    const key = JSON.stringify([name, subtitle.toLowerCase()]);
    const number = (counts.get(key) ?? 0) + 1;
    counts.set(key, number);
    return { station, subtitle, number, key };
  });
  // 序号仅用于当前列表内仍难以区分的行，追加分页时不改变已有顺序。
  return rows.map(({ station, subtitle, key, number }) => {
    if (counts.get(key)! > 1) subtitle = t('radio.sourceNumber', { number }) + ' · ' + subtitle;
    return { station, subtitle, label: [station.name, subtitle].filter(Boolean).join(' · ') };
  });
}
