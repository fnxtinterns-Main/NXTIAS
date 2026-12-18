(function (root) {
  "use strict";

  // Single shared disposable/temporary email provider domain list & format rules (Node + Browser)
  const DISPOSABLE_EMAIL_DOMAINS = new Set([
    "0-mail.com", "0815.ru", "0clickemail.com", "0wnd.net", "0wnd.org",
    "10mail.org", "10minutemail.co.za", "10minutemail.com", "10minutemail.de",
    "10minutemail.net", "10minutemail.org", "10minmail.com", "123-m.com",
    "1chuan.com", "1pad.de", "20mail.it", "20minutemail.com", "2prong.com",
    "30minutemail.com", "33mail.com", "3d-painting.com", "4warding.com",
    "4warding.net", "4warding.org", "60minutemail.com", "675hosting.com",
    "675hosting.net", "675hosting.org", "6url.com", "75hosting.com",
    "7tags.com", "9ox.net", "a-bc.net", "afrobacon.com", "ajaxapp.net",
    "amilegit.com", "amiri.net", "amiriindustries.com", "anonbox.net",
    "anonymbox.com", "antichef.com", "antichef.net", "antispam.de",
    "baxomale.ht.cx", "beefmilk.com", "binkmail.com", "bio-muesli.net",
    "bobmail.info", "bodhi.lawlita.com", "bofthew.com", "brefmail.com",
    "broadbandninja.com", "bsnow.net", "bugmenot.com", "bumpymail.com",
    "burnermail.io", "casualdx.com", "centermail.com", "centermail.net",
    "chammy.info", "childsavetrust.org", "chogmail.com", "choicemail1.com",
    "clixser.com", "cmail.net", "cmail.org", "coldemail.info",
    "cool.fr.nf", "correo.blogos.net", "cosmorph.com", "courriel.fr.nf",
    "courrieltemporaire.com", "crapmail.org", "crazymailing.com",
    "cubiclink.com", "curryworld.de", "cust.in", "dacoolest.com",
    "dandikmail.com", "dayrep.com", "dcemail.com", "deadaddress.com",
    "deadspam.com", "delikkt.de", "despam.it", "despammed.com",
    "devnullmail.com", "dfgh.net", "digitalsanctuary.com", "dingbone.com",
    "discard.email", "discardmail.com", "discardmail.de", "disposable.cf",
    "disposable.ga", "disposable.ml", "disposableaddress.com",
    "disposableemailaddresses.com", "disposableinbox.com", "dispose.it",
    "disposeamail.com", "disposemail.com", "dispostable.com", "dm.w3internet.co.uk",
    "dodgeit.com", "dodgit.com", "dodgit.org", "donemail.ru", "dontreg.com",
    "dontsendmespam.de", "drdrb.net", "dropmail.me", "dump-email.info",
    "dumpandjunk.com", "dumpmail.de", "dumpyemail.com", "e4ward.com",
    "easytrashmail.com", "einrot.com", "email60.com", "emaildienst.de",
    "emailfake.com", "emailgo.de", "emailias.com", "emailigo.de",
    "emailinfive.com", "emaillime.com", "emailmiser.com", "emailondeck.com",
    "emailsensei.com", "emailtemporanea.com", "emailtemporanea.net",
    "emailtemporar.ro", "emailtemporario.com.br", "emailthe.net",
    "emailtmp.com", "emailto.de", "emailwarden.com", "emailx.at.hm",
    "emailxfer.com", "emz.net", "enterto.com", "ephemail.net",
    "etranquil.com", "etranquil.net", "etranquil.org", "evopo.com",
    "explodemail.com", "express.net.ua", "eyepaste.com", "fakeinbox.com",
    "fakeinformation.com", "fakemail.fr", "fakemail.net", "fakemailgenerator.com",
    "fastacura.com", "fastchevy.com", "fastchrysler.com", "fastkawasaki.com",
    "fastmazda.com", "fastmitsubishi.com", "fastnissan.com", "fastsubaru.com",
    "fastsuzuki.com", "fasttoyota.com", "fastyamaha.com", "filzmail.com",
    "fizmail.com", "fleckens.hu", "fr33mail.info", "frapmail.com",
    "friendlymail.co.uk", "front14.org", "fuckingduh.com", "fudgerub.com",
    "fyii.de", "garbagemail.org", "garliclife.com", "get1mail.com",
    "get2mail.fr", "getairmail.com", "getnada.com", "getonemail.com",
    "getonemail.net", "ghosttexter.de", "giantmail.de", "girlsundertheinfluence.com",
    "gishpuppy.com", "goemailgo.com", "gorillaswithdirtyarmpits.com",
    "gotmail.net", "gotmail.org", "gotti.otherinbox.com", "great-host.in",
    "greensloth.com", "grr.la", "gsrv.co.uk", "guerillamail.biz",
    "guerillamail.com", "guerillamail.net", "guerillamail.org", "guerrillamail.biz",
    "guerrillamail.com", "guerrillamail.de", "guerrillamail.info", "guerrillamail.net",
    "guerrillamail.org", "guerrillamailblock.com", "gustr.com", "harakirimail.com",
    "hat-geld.de", "hatespam.org", "herp.in", "hidemail.de", "hidzz.com",
    "hmamail.com", "hochsitze.com", "hopemail.biz", "hotpop.com", "hulapla.de",
    "ieatspam.eu", "ieatspam.info", "ieh-mail.de", "ihateyoualot.info",
    "iheartspam.org", "imails.info", "inbax.tk", "inbox.si", "inboxalias.com",
    "inboxbear.com", "inboxclean.com", "inboxclean.org", "inboxkitten.com",
    "incognitomail.com", "incognitomail.net", "incognitomail.org", "insorg-mail.info",
    "instant-mail.de", "ip6.li", "irish2me.com", "iwi.net", "jetable.com",
    "jetable.fr.nf", "jetable.net", "jetable.org", "jnxjn.com", "jourrapide.com",
    "jsrsolutions.com", "junk1e.com", "kasmail.com", "kaspop.com", "keepmymail.com",
    "killmail.com", "killmail.net", "kir.ch.tc", "klassmaster.com", "klzlk.com",
    "koszmail.pl", "kurzepost.de", "lawlita.com", "letthemeatspam.com", "lhsdv.com",
    "lifebyfood.com", "link2mail.net", "litedrop.com", "lol.ovpn.to", "lookugly.com",
    "lopl.co.cc", "lortemail.dk", "lr78.com", "lroid.com", "lukop.dk",
    "m21.cc", "mail-filter.com", "mail-temporaire.fr", "mail.by", "mail.mezimages.net",
    "mail2rss.org", "mail333.com", "mail4trash.com", "mailbidon.com", "mailbiz.biz",
    "mailblocks.com", "mailbucket.org", "mailcat.biz", "mailcatch.com", "mailde.de",
    "mailde.info", "maildrop.cc", "maildx.com", "maileater.com", "mailed.ro",
    "mailexpire.com", "mailfa.tk", "mailforspam.com", "mailfreeonline.com",
    "mailguard.me", "mailimate.com", "mailin8r.com", "mailinater.com",
    "mailinator.com", "mailinator.net", "mailinator.org", "mailinator2.com",
    "mailincubator.com", "mailismagic.com", "mailme.lv", "mailme24.com",
    "mailmetrash.com", "mailmoat.com", "mailms.com", "mailnator.com",
    "mailnesia.com", "mailnull.com", "mailorg.org", "mailpick.biz",
    "mailproxsy.com", "mailquack.com", "mailrock.biz", "mailsac.com",
    "mailscrap.com", "mailshell.com", "mailsiphon.com", "mailslite.com",
    "mailtemp.info", "mailtome.de", "mailtothis.com", "mailtrash.net",
    "mailtv.net", "mailtv.tv", "mailzilla.com", "mailzilla.org", "makemetheking.com",
    "manybrain.com", "mbx.cc", "mega.zik.dj", "meinspamschutz.de", "meltmail.com",
    "messagebeamer.de", "mezimages.net", "mierdamail.com", "migumail.com",
    "mintemail.com", "mjukglass.nu", "moakt.com", "mobi.web.id", "moburl.com",
    "mohmal.com", "moncourrier.fr.nf", "monemail.fr.nf", "monmail.fr.nf",
    "monumentmail.com", "mt2009.com", "mt2014.com", "mx0.wwwnew.eu",
    "my10minutemail.com", "mycard.net.ua", "mycleaninbox.net", "mypartyclip.de",
    "myphantomemail.com", "mysamp.de", "mytemp.email", "mytempemail.com",
    "mytempmail.com", "mytrashmail.com", "nada.email", "neomailbox.com",
    "nepwk.com", "nervmich.net", "nervtmich.net", "netmails.com", "netmails.net",
    "netzidiot.de", "neverbox.com", "nice-4u.com", "nincsmail.hu", "nnh.com",
    "no-spam.ws", "noblepioneer.com", "nobulk.com", "noclickemail.com",
    "nogmailspam.info", "nomail.pw", "nomail.xl.cx", "nomail2me.com",
    "nomorespamemails.com", "nospam.ze.tc", "nospam4.us", "nospamfor.us",
    "nospammail.net", "notmailinator.com", "nowhere.org", "nowmymail.com",
    "nurfuerspam.de", "nwldx.com", "objectmail.com", "obobbo.com",
    "odnorazovoe.ru", "oneoffemail.com", "onewaymail.com", "onlatedotcom.info",
    "online.ms", "opayq.com", "ordinaryamerican.net", "otherinbox.com",
    "ovpn.to", "owlpic.com", "pancakemail.com", "pcusers.otherinbox.com",
    "pjjkp.com", "plexolan.de", "politikerclub.de",
    "poofy.org", "pookmail.com", "privacy.net", "privatdemail.net",
    "proxymail.eu", "prtnx.com", "punkass.com", "putthisinyourspamdatabase.com",
    "quickinbox.com", "rcpt.at", "reallymymail.com", "realtyalerts.ca",
    "recode.me", "recursor.net", "regbypass.com", "regbypass.comsafe-mail.net",
    "rejectmail.com", "reliable-mail.com", "rhyta.com", "rmqkr.net",
    "royal.net", "rppkn.com", "rtrtr.com", "s0ny.net", "safe-mail.net",
    "safersignup.de", "safetymail.info", "safetypost.de", "sandelf.de",
    "saynotospams.com", "schafmail.de", "schrott-email.de", "secretemail.de",
    "secure-mail.biz", "selfdestructingmail.com", "send22u.info",
    "sendspamhere.com", "sharklasers.com", "shieldemail.com", "shiftmail.com",
    "shitmail.me", "shitware.nl", "shmeriously.com", "shortmail.net",
    "sibmail.com", "sinnlos-mail.de", "skeefmail.com", "slapsfromlastnight.com",
    "slaskpost.se", "slopsbox.com", "slushmail.com", "smashmail.de",
    "smellfear.com", "snakemail.com", "sneakemail.com", "sneakmail.de",
    "snkmail.com", "sofimail.com", "sofort-mail.de", "sogetthis.com",
    "soodonims.com", "spam.la", "spam.su", "spam4.me", "spamail.de",
    "spamarrest.com", "spamavert.com", "spambob.com", "spambob.net",
    "spambob.org", "spambog.com", "spambog.de", "spambog.ru", "spambox.info",
    "spambox.irishspringrealty.com", "spambox.us", "spamcannon.com",
    "spamcannon.net", "spamcero.com", "spamcon.org", "spamcorptastic.com",
    "spamcowboy.com", "spamcowboy.net", "spamcowboy.org", "spamday.com",
    "spamex.com", "spamfree.eu", "spamfree24.com", "spamfree24.de",
    "spamfree24.eu", "spamfree24.info", "spamfree24.net", "spamfree24.org",
    "spamgoes.in", "spamgourmet.com", "spamgourmet.net", "spamgourmet.org",
    "spamherelots.com", "spamhereplease.com", "spamhole.com", "spamify.com",
    "spaminator.de", "spamkill.info", "spaml.com", "spaml.de", "spammotel.com",
    "spamobox.com", "spamoff.de", "spamslicer.com", "spamspot.com",
    "spamthis.co.uk", "spamthisplease.com", "spamtrail.com", "spamtroll.net",
    "speed.1s.fr", "spoofmail.de", "stuffmail.de", "super-auswahl.de",
    "supergreatmail.com", "supermailer.jp", "superrito.com", "superstachel.de",
    "suremail.info", "talkinator.com", "tafmail.com", "tagyourself.com",
    "teewars.org", "teleworm.com", "teleworm.us", "temp-mail.com",
    "temp-mail.de", "temp-mail.io", "temp-mail.org", "temp-mail.ru",
    "tempail.com", "tempalias.com", "tempe-mail.com", "tempemail.biz",
    "tempemail.co.za", "tempemail.com", "tempemail.net", "tempinbox.co.uk",
    "tempinbox.com", "tempmail.co", "tempmail.de", "tempmail.dev",
    "tempmail.com", "tempmail.eu", "tempmail.it", "tempmail.net", "tempmail.org",
    "tempmail.us", "tempmail2.com", "tempmailaddress.com", "tempmailer.com",
    "tempmailer.de", "tempomail.fr", "temporarily.de", "temporarioemail.com.br",
    "temporaryemail.net", "temporaryemail.us", "temporaryforwarding.com",
    "temporaryinbox.com", "temporarymailaddress.com", "tempr.email",
    "thanksnospam.info", "thankyou2010.com", "thc.st", "thelimestones.com",
    "thisisnotmyrealemail.com", "thismail.net", "throwawayemailaddress.com",
    "throwawaymail.com", "throwaway.email", "tilien.com", "tittbit.in",
    "tmailinator.com", "tmpmail.net", "tmpmail.org", "toiea.com",
    "tradermail.info", "trash-amil.com", "trash-mail.at", "trash-mail.com",
    "trash-mail.de", "trash2009.com", "trashdevil.com", "trashemail.de",
    "trashmail.at", "trashmail.com", "trashmail.de", "trashmail.me",
    "trashmail.net", "trashmail.org", "trashmail.ws", "trashmailer.com",
    "trashymail.com", "trashymail.net", "trbvm.com", "trialmail.de",
    "trillianpro.com", "turual.com", "twinmail.de", "tyldd.com", "uggsrock.com",
    "umail.net", "uroid.com", "us.af", "venompen.com", "veryday.ch",
    "veryrealemail.com", "viditag.com", "viewcastmedia.com", "viewcastmedia.net",
    "viewcastmedia.org", "vomoto.com", "vpn.st", "vsimcard.com", "vubby.com",
    "walala.org", "walkmail.net", "wasteland.rfc822.org", "webemail.me",
    "webm4il.info", "weg-werf-email.de", "wegwerf-emails.de", "wegwerfadresse.de",
    "wegwerfemail.com", "wegwerfemail.de", "wegwerfmail.de", "wegwerfmail.net",
    "wegwerfmail.org", "wetrainbayarea.com", "wetrainbayarea.org", "wh4f.org",
    "whyspam.me", "willhackforfood.biz", "willselfdestruct.com", "winemaven.info",
    "wronghead.com", "wuzup.net", "wuzupmail.net", "www.e4ward.com",
    "www.gishpuppy.com", "www.mailinator.com", "wwwnew.eu", "x.ip6.li",
    "xagloo.com", "xemaps.com", "xents.com", "xmaily.com", "xoxy.net",
    "yep.it", "yogamaven.com", "yopmail.com", "yopmail.fr", "yopmail.gq",
    "yopmail.net", "yourdomain.com", "ypmail.webarnak.fr.eu.org", "yuurok.com",
    "z1p.biz", "za.com", "zehnminuten.de", "zehnminutenmail.de", "zetmail.com",
    "zippymail.info", "zoemail.net", "zoemail.org", "zomg.info",
  ]);

  function normalizeEmail(email) {
    return String(email || "").trim().toLowerCase();
  }

  function isValidEmailFormat(email) {
    const s = normalizeEmail(email);
    if (!s || s.length > 254 || s.includes("..")) return false;
    const parts = s.split("@");
    if (parts.length !== 2) return false;
    const local = parts[0];
    const domain = parts[1];
    if (!local || local.length > 64 || local.startsWith(".") || local.endsWith(".")) return false;
    if (!domain || domain.length > 253 || domain.startsWith("-") || domain.endsWith("-")) return false;
    if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return false;
    const labels = domain.split(".");
    if (labels.length < 2) return false;
    for (let i = 0; i < labels.length; i += 1) {
      const lbl = labels[i];
      if (!lbl || lbl.length > 63 || lbl.startsWith("-") || lbl.endsWith("-") || !/^[a-z0-9-]+$/.test(lbl)) {
        return false;
      }
    }
    const tld = labels[labels.length - 1];
    return /^(?:[a-z]{2,24}|xn--[a-z0-9]{1,59})$/.test(tld);
  }

  function isDisposableEmail(email) {
    const s = normalizeEmail(email);
    const atIdx = s.lastIndexOf("@");
    if (atIdx < 0) return false;
    const domain = s.slice(atIdx + 1);
    if (!domain) return false;
    if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) return true;
    const parts = domain.split(".");
    for (let i = 1; i < parts.length - 1; i += 1) {
      const parent = parts.slice(i).join(".");
      if (DISPOSABLE_EMAIL_DOMAINS.has(parent)) return true;
    }
    return false;
  }

  function validateRegistrationEmail(rawEmail) {
    const email = normalizeEmail(rawEmail);
    if (!isValidEmailFormat(email)) {
      return { ok: false, email: email, error: "Please enter a valid email address." };
    }
    if (isDisposableEmail(email)) {
      return {
        ok: false,
        email: email,
        error: "Temporary or disposable email addresses are not allowed. Please use a valid personal or institutional email.",
      };
    }
    return { ok: true, email: email, error: null };
  }

  const exported = {
    DISPOSABLE_EMAIL_DOMAINS: DISPOSABLE_EMAIL_DOMAINS,
    normalizeEmail: normalizeEmail,
    isValidEmailFormat: isValidEmailFormat,
    isDisposableEmail: isDisposableEmail,
    validateRegistrationEmail: validateRegistrationEmail,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
  if (root) {
    root.NxtEmailRules = exported;
  }
})(typeof window !== "undefined" ? window : null);
