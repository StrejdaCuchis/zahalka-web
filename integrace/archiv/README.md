# Denní sestavení Programu Zahálky

Samostatný Google Apps Script denně kolem 00.30 pražského času požádá Vercel o nové sestavení webu. Google může spuštění posunout až o 15 minut na obě strany.

1. V projektu Zahálky na Vercelu otevřete **Settings → Git → Deploy Hooks**. Vytvořte hook „Denní sestavení archivu“ pro produkční větev `main`.
2. V [Google Apps Scriptu](https://script.google.com/) vytvořte samostatný projekt a vložte [Code.gs](Code.gs). V nastavení projektu zapněte zobrazení manifestu a vložte [appsscript.json](appsscript.json).
3. V nastavení projektu přidejte do **Script properties** vlastnost `VERCEL_DEPLOY_HOOK` s adresou z Vercelu. Tato adresa umožňuje spustit sestavení každému, kdo ji zná, proto ji uložte pouze do vlastností skriptu.
4. Spusťte `spustSestaveniWebu`, udělte požadovaná oprávnění a na Vercelu v **Deployments** ověřte, že sestavení z hooku doběhlo úspěšně.
5. Spusťte `naplanujDenniSestaveni` pod účtem správce webu. V **Triggers** ověřte jeden denní spouštěč funkce `spustSestaveniWebu`. Pro vypnutí automatického sestavování stačí tento spouštěč odstranit.

Archiv se na živém webu zobrazí po nasazení změn Programu z produkční větve.

[Deploy Hooks ve Vercelu](https://vercel.com/docs/deploy-hooks) · [Časové spouštěče Google Apps Scriptu](https://developers.google.com/apps-script/guides/triggers/installable#time-driven_triggers)
