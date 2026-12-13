import type { Locale } from './i18n';

export const refreshMessages: Record<Locale, { frequency: string; manual: string; unit: string; openHint: string; tags: string; watchOnly: string; check: string; checking: string; cancel: string; last: string; never: string; failed: string; unchanged: string }> = {
  'zh-CN': { frequency: '刷新频率', manual: '手动刷新', unit: '分钟', openHint: '仅在页面打开且联网时自动刷新。', tags: '标签（逗号分隔）', watchOnly: '仅监测', check: '立即检查', checking: '正在检查…', cancel: '取消检查', last: '最近检查', never: '尚未检查', failed: '检查失败', unchanged: '检查正常，暂无新变化' },
  en: { frequency: 'Refresh frequency', manual: 'Manual', unit: 'min', openHint: 'Automatic refresh runs only while this page is open and online.', tags: 'Tags (comma-separated)', watchOnly: 'Watch only', check: 'Check now', checking: 'Checking…', cancel: 'Cancel check', last: 'Last check', never: 'Not checked yet', failed: 'Check failed', unchanged: 'Checked, no changes' },
  ja: { frequency: '更新頻度', manual: '手動', unit: '分', openHint: '自動更新はページを開いてオンラインの間のみ実行されます。', tags: 'タグ（カンマ区切り）', watchOnly: '監視のみ', check: '今すぐ確認', checking: '確認中…', cancel: '確認を中止', last: '前回の確認', never: '未確認', failed: '確認失敗', unchanged: '確認済み、変更なし' },
  es: { frequency: 'Frecuencia de actualización', manual: 'Manual', unit: 'min', openHint: 'La actualización automática solo funciona con la página abierta y conexión.', tags: 'Etiquetas (separadas por comas)', watchOnly: 'Solo seguimiento', check: 'Comprobar ahora', checking: 'Comprobando…', cancel: 'Cancelar', last: 'Última comprobación', never: 'Sin comprobar', failed: 'Error al comprobar', unchanged: 'Sin cambios' },
  de: { frequency: 'Aktualisierungsintervall', manual: 'Manuell', unit: 'Min.', openHint: 'Automatische Aktualisierung läuft nur bei geöffneter Seite und Internetverbindung.', tags: 'Tags (durch Kommas getrennt)', watchOnly: 'Nur beobachten', check: 'Jetzt prüfen', checking: 'Prüfung läuft…', cancel: 'Abbrechen', last: 'Letzte Prüfung', never: 'Noch nicht geprüft', failed: 'Prüfung fehlgeschlagen', unchanged: 'Geprüft, keine Änderungen' },
};

export function refreshLabel(minutes: number, locale: Locale): string {
  const message = refreshMessages[locale];
  return minutes > 0 ? `${minutes} ${message.unit}` : message.manual;
}
