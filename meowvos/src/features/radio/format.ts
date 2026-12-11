import { countryName, type RadioStation } from './services/directory';
export function stationSubtitle(station: RadioStation, language = 'zh') {
  const region = station.countryCode ? countryName(station.countryCode, language) : '';
  const codec = station.codec && station.codec.toUpperCase() !== 'UNKNOWN' ? station.codec : '';
  return [region, codec].filter(Boolean).join(' · ');
}
