import type { Locale } from './i18n.ts';

export interface WaitlistCopy {
  triggerAria: string;
  triggerTip: string;
  telegraph: string;
  welcomeTip: string;
  dismissTip: string;
  receipt: string;
  title: string;
  subtitle: string;
  emailLabel: string;
  emailPlaceholder: string;
  submit: string;
  submitting: string;
  privacyNote: string;
  alreadyJoined: string;
  changeEmail: string;
  invalidEmail: string;
  web3formsNotice: string;
  errorPrefix: string;
  closeAria: string;
}

export const WAITLIST_COPY: Record<Locale, WaitlistCopy> = {
  'zh-CN': {
    triggerAria: '打开 Roche Cloud 候补名单',
    triggerTip: '加入候补名单',
    telegraph: '来自外太空的邀请… 滋滋滋',
    welcomeTip: '欢迎订阅 Roche Cloud，抢先获取上线通知。',
    dismissTip: '暂时关闭提示',
    receipt: '哔哔哔… 已收到',
    title: '加入 Roche Cloud 候补名单',
    subtitle: '留下邮箱，Roche Cloud 开放时会通知你。',
    emailLabel: '邮箱地址',
    emailPlaceholder: 'name@example.com',
    submit: '发送信号',
    submitting: '正在发送…',
    privacyNote: '邮箱仅用于候补名单和开放通知。',
    alreadyJoined: '你已加入候补名单。',
    changeEmail: '更换邮箱',
    invalidEmail: '请输入有效的邮箱地址。',
    web3formsNotice: '提交由 Web3Forms 处理。',
    errorPrefix: '发送失败，请重试。',
    closeAria: '关闭候补名单',
  },
  en: {
    triggerAria: 'Open the Roche Cloud waitlist',
    triggerTip: 'Join the waitlist',
    telegraph: 'Transmission from outer orbit… bzzzt',
    welcomeTip: 'Join Roche Cloud early and be first to hear when it launches.',
    dismissTip: 'Dismiss this invitation',
    receipt: 'Beep beep… Signal received',
    title: 'Join the Roche Cloud waitlist',
    subtitle: 'Leave your email and we’ll let you know when Roche Cloud opens.',
    emailLabel: 'Email address',
    emailPlaceholder: 'name@example.com',
    submit: 'Send signal',
    submitting: 'Sending…',
    privacyNote: 'We use your email for the waitlist and launch updates only.',
    alreadyJoined: 'You’re on the waitlist.',
    changeEmail: 'Change email',
    invalidEmail: 'Enter a valid email address.',
    web3formsNotice: 'Web3Forms processes your submission.',
    errorPrefix: 'Couldn’t send your signal. Please try again.',
    closeAria: 'Close the waitlist',
  },
  ja: {
    triggerAria: 'Roche Cloud の先行登録を開く',
    triggerTip: '先行登録',
    telegraph: '軌道の彼方から招待状… ザザッ',
    welcomeTip: 'Roche Cloud に登録して、公開のお知らせをいち早く受け取りましょう。',
    dismissTip: 'この案内を閉じる',
    receipt: 'ピピピ… 信号を受信しました',
    title: 'Roche Cloud の先行登録',
    subtitle: 'Roche Cloud の公開をメールでお知らせします。',
    emailLabel: 'メールアドレス',
    emailPlaceholder: 'name@example.com',
    submit: '信号を送る',
    submitting: '送信中…',
    privacyNote: 'メールアドレスは先行登録と公開のお知らせにのみ使用します。',
    alreadyJoined: '先行登録が完了しています。',
    changeEmail: 'メールアドレスを変更',
    invalidEmail: '有効なメールアドレスを入力してください。',
    web3formsNotice: '送信内容は Web3Forms が処理します。',
    errorPrefix: '送信できませんでした。もう一度お試しください。',
    closeAria: '先行登録を閉じる',
  },
  es: {
    triggerAria: 'Abrir la lista de espera de Roche Cloud',
    triggerTip: 'Inscribirse en la lista de espera',
    telegraph: 'Transmisión desde la órbita exterior… bzzzt',
    welcomeTip: 'Suscríbete a Roche Cloud para recibir primero las novedades del lanzamiento.',
    dismissTip: 'Cerrar esta invitación',
    receipt: 'Bip, bip… Señal recibida',
    title: 'Lista de espera de Roche Cloud',
    subtitle: 'Deja tu correo y te avisaremos cuando Roche Cloud esté disponible.',
    emailLabel: 'Correo electrónico',
    emailPlaceholder: 'nombre@ejemplo.com',
    submit: 'Enviar señal',
    submitting: 'Enviando…',
    privacyNote: 'Usamos tu correo solo para la lista de espera y los avisos de lanzamiento.',
    alreadyJoined: 'Ya estás en la lista de espera.',
    changeEmail: 'Cambiar correo',
    invalidEmail: 'Introduce un correo electrónico válido.',
    web3formsNotice: 'Web3Forms procesa tu inscripción.',
    errorPrefix: 'No se pudo enviar tu señal. Inténtalo de nuevo.',
    closeAria: 'Cerrar la lista de espera',
  },
  de: {
    triggerAria: 'Warteliste für Roche Cloud öffnen',
    triggerTip: 'Auf die Warteliste',
    telegraph: 'Funkspruch aus der äußeren Umlaufbahn… bzzzt',
    welcomeTip: 'Abonniere Roche Cloud und erfahre als Erste:r vom Start.',
    dismissTip: 'Hinweis schließen',
    receipt: 'Piep, piep… Signal empfangen',
    title: 'Warteliste für Roche Cloud',
    subtitle: 'Hinterlasse deine E-Mail-Adresse und wir geben dir zum Start von Roche Cloud Bescheid.',
    emailLabel: 'E-Mail-Adresse',
    emailPlaceholder: 'name@beispiel.de',
    submit: 'Signal senden',
    submitting: 'Wird gesendet…',
    privacyNote: 'Wir verwenden deine E-Mail-Adresse nur für die Warteliste und Startmeldungen.',
    alreadyJoined: 'Du stehst auf der Warteliste.',
    changeEmail: 'E-Mail-Adresse ändern',
    invalidEmail: 'Gib eine gültige E-Mail-Adresse ein.',
    web3formsNotice: 'Web3Forms verarbeitet deine Anmeldung.',
    errorPrefix: 'Dein Signal konnte nicht gesendet werden. Versuch es erneut.',
    closeAria: 'Warteliste schließen',
  },
};
