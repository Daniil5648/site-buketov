// Настройки живого мастер-класса. Меняется только этот файл.
export const LIVE = {
  // Ссылка на Realtime Database (Firebase Console → Realtime Database).
  databaseURL: "https://vercelcollegesite-a1fe3-default-rtdb.firebaseio.com",

  // Узел в базе, где лежит всё состояние мастер-класса.
  path: "workshop",

  // Web API Key проекта (Project settings → General → Web API key).
  // Пусто  = пульт пишет в базу без входа (работает с тестовыми правилами).
  // Указан = пульт требует вход по email/паролю, писать в базу сможешь только ты
  //          (нужны правила из database.rules.json, см. README-LIVE.md).
  apiKey: ""
};
