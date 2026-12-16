function naplanujDenniSestaveni() {
  nactiVercelDeployHook_();

  const zamek = LockService.getScriptLock();
  zamek.waitLock(5000);
  try {
    const handler = 'spustSestaveniWebu';
    const uzNaplanovano = ScriptApp.getProjectTriggers().some((trigger) =>
      trigger.getHandlerFunction() === handler && trigger.getEventType() === ScriptApp.EventType.CLOCK
    );
    if (uzNaplanovano) return;

    ScriptApp.newTrigger(handler)
      .timeBased()
      .atHour(0)
      .nearMinute(30)
      .everyDays(1)
      .inTimezone('Europe/Prague')
      .create();
  } finally {
    zamek.releaseLock();
  }
}

function spustSestaveniWebu() {
  const url = nactiVercelDeployHook_();
  let odpoved;
  try {
    odpoved = UrlFetchApp.fetch(url, {
      method: 'post',
      followRedirects: false,
      muteHttpExceptions: true,
    });
  } catch {
    // Chybové hlášení UrlFetchApp může obsahovat neveřejnou adresu.
    throw new Error('Požadavek na sestavení se nepodařilo odeslat na Vercel.');
  }

  const kod = odpoved.getResponseCode();
  if (kod < 200 || kod >= 300) {
    throw new Error(`Vercel nepřijal požadavek na sestavení (HTTP ${kod}).`);
  }

  console.info('Vercel přijal požadavek na sestavení Zahálky.');
}

function nactiVercelDeployHook_() {
  const url = PropertiesService.getScriptProperties().getProperty('VERCEL_DEPLOY_HOOK')?.trim();
  if (!/^https:\/\/api\.vercel\.com\/v1\/integrations\/deploy\/prj_[\w-]+\/[\w-]+$/.test(url ?? '')) {
    throw new Error('Ve vlastnostech skriptu nastavte platnou adresu VERCEL_DEPLOY_HOOK.');
  }
  return url;
}
