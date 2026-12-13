import type { Locale } from './i18n';

export const refreshMessages: Record<Locale, { frequency: string; manual: string; unit: string; openHint: string; tags: string; watchOnly: string }> = {
  'zh-CN': { frequency: '刷新频率', manual: '手动刷新', unit: '分钟', openHint: '仅在页面打开且联网时自动刷新。', tags: '标签（逗号分隔）', watchOnly: '仅监测' },
  en: { frequency: 'Refresh frequency', manual: 'Manual', unit: 'min', openHint: 'Automatic refresh runs only while this page is open and online.', tags: 'Tags (comma-separated)', watchOnly: 'Watch only' },
  ja: { frequency: '更新頻度', manual: '手動', unit: '分', openHint: '自動更新はページを開いてオンラインの間のみ実行されます。', tags: 'タグ（カンマ区切り）', watchOnly: '監視のみ' },
  es: { frequency: 'Frecuencia de actualización', manual: 'Manual', unit: 'min', openHint: 'La actualización automática solo funciona con la página abierta y conexión.', tags: 'Etiquetas (separadas por comas)', watchOnly: 'Solo seguimiento' },
  de: { frequency: 'Aktualisierungsintervall', manual: 'Manuell', unit: 'Min.', openHint: 'Automatische Aktualisierung läuft nur bei geöffneter Seite und Internetverbindung.', tags: 'Tags (durch Kommas getrennt)', watchOnly: 'Nur beobachten' },
};

export function refreshLabel(minutes: number, locale: Locale): string {
  const message = refreshMessages[locale];
  return minutes > 0 ? `${minutes} ${message.unit}` : message.manual;
}
