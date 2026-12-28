// Used for proper routing of assets in edge and agent deployments
const _errorsBasePath = (() => {
  const src = document.currentScript?.src;
  if (src) return src.substring(0, src.lastIndexOf("/"));
  return "/_fs-ch-1T1wmsGaOgGaSxcX";
})();

const _t = (() => {
  try {
    const tr = {
      en: {
        somethingWrong: "Oops, something went wrong.",
        checkConnection:
          "Please check your connection, disable any ad blockers, or try using a different browser.",
        cookiesDisabled: "It looks like cookies are disabled in your browser.",
        enableCookies: "Please enable cookies to continue.",
        companyLogoAlt: "Company Logo",
        fastlyLogoAlt: "Fastly Logo",
      },
      fr: {
        somethingWrong: "Oups, une erreur est survenue.",
        checkConnection:
          "Veuillez vérifier votre connexion, désactiver les bloqueurs de publicités ou essayer un autre navigateur.",
        cookiesDisabled:
          "Il semble que les cookies soient désactivés dans votre navigateur.",
        enableCookies: "Veuillez activer les cookies pour continuer.",
        companyLogoAlt: "Logo de l'entreprise",
        fastlyLogoAlt: "Logo Fastly",
      },
      es: {
        somethingWrong: "Vaya, algo salió mal.",
        checkConnection:
          "Verifique su conexión, desactive los bloqueadores de anuncios o intente usar otro navegador.",
        cookiesDisabled:
          "Parece que las cookies están desactivadas en su navegador.",
        enableCookies: "Habilite las cookies para continuar.",
        companyLogoAlt: "Logo de la empresa",
        fastlyLogoAlt: "Logo de Fastly",
      },
    };
    const langs =
      navigator.languages && navigator.languages.length
        ? navigator.languages
        : [navigator.language || "en"];
    let loc = "en";
    for (const l of langs) {
      const p = l.split("-")[0].toLowerCase();
      if (tr[p]) {
        loc = p;
        break;
      }
    }
    return (k) => tr[loc][k] || tr.en[k];
  } catch {
    var fallback = {
      somethingWrong: "Oops, something went wrong.",
      checkConnection:
        "Please check your connection, disable any ad blockers, or try using a different browser.",
      cookiesDisabled: "It looks like cookies are disabled in your browser.",
      enableCookies: "Please enable cookies to continue.",
      companyLogoAlt: "Company Logo",
      fastlyLogoAlt: "Fastly Logo",
    };
    return (k) => fallback[k] || k;
  }
})();

async function handleScriptError() {
  const errorSpan = document.createElement("span");
  errorSpan.classList.add("error-span");

  const errorText = document.createElement("p");

  // First check if cookies are enabled, returns general error message if true.
  // If false, returns cookie-specific error message.
  if (areCookiesEnabled()) {
    errorSpan.textContent = _t("somethingWrong");
    errorText.textContent = _t("checkConnection");
  } else {
    errorSpan.textContent = _t("cookiesDisabled");
    errorText.textContent = _t("enableCookies");
  }

  const errorTextContainer = document.createElement("div");
  errorTextContainer.classList.add("error-text-container");
  errorTextContainer.setAttribute("role", "alert");
  errorTextContainer.setAttribute("aria-live", "polite");

  const errorScriptPage = document.createElement("div");
  errorScriptPage.classList.add("error-page");

  const errorScriptContainer = document.createElement("div");
  errorScriptContainer.classList.add("error-container");

  const fastlyLogo = await fetchAndCreateLogo();

  const errorIcon = document.createElement("img");
  errorIcon.src = `${_errorsBasePath}/assets/errorIcon.svg`;
  errorIcon.alt = "";
  errorIcon.setAttribute("role", "presentation");
  errorIcon.classList.add("errorIcon");

  errorTextContainer.appendChild(errorIcon);
  errorTextContainer.appendChild(errorSpan);

  errorScriptContainer.appendChild(fastlyLogo);
  errorScriptContainer.appendChild(errorTextContainer);
  errorScriptContainer.appendChild(errorText);

  errorScriptPage.appendChild(errorScriptContainer);
  document.body.appendChild(errorScriptPage);
}

// Tests if cookies are enabled, returns a bool.
function areCookiesEnabled() {
  document.cookie = "testcookie=1; max-age=1; SameSite=Strict";

  const cookiesEnabled = document.cookie.indexOf("testcookie") !== -1;

  return cookiesEnabled;
}

// The logo selection below (isDarkPalette, probeImage, isImageAvailable,
// selectLogo) is duplicated in client-script/errors.js and
// client-script/typescript/src/challengeUI.ts, where it is tested. Keep the
// three in sync; this copy has no tests of its own.

// Follow the palette the page actually renders rather than the OS
// preference: styles.css sets --logo-theme in its dark blocks (covering both
// prefers-color-scheme and data-theme). Pages without that stylesheet, such as
// embedded challenges on customer pages, stay light. Evaluated once, when the
// logo is chosen; it does not swap if the theme changes while the page is open.
function isDarkPalette() {
  return (
    getComputedStyle(document.documentElement)
      .getPropertyValue("--logo-theme")
      .trim() === "dark"
  );
}

async function probeImage(url, signal) {
  try {
    const response = await (signal ? fetch(url, { signal }) : fetch(url));
    const contentType = response.headers.get("content-type");
    const usable =
      response.ok && !!contentType && contentType.startsWith("image/");
    if (usable) {
      // The <img> requests this same URL next. Let the body finish so it
      // lands in the HTTP cache and the image is downloaded once; reading it
      // in the background keeps the probe from waiting on it. Cancelling here
      // would leave a cold logo uncached and force a second download.
      response.arrayBuffer().catch(() => undefined);
    } else {
      // Never displayed, so stop downloading it.
      if (response.body) {
        response.body.cancel().catch(() => undefined);
      }
    }
    return usable;
  } catch {
    return false;
  }
}

// /fastly/dark-logo is optional, so a stalled request for it must not hold up
// the error UI: give up after this long and treat it as missing. It is
// generous so that a cold origin fetch of a real dark logo does not randomly
// lose to the light card; customers should still serve it cacheable.
const DARK_LOGO_PROBE_TIMEOUT_MS = 3000;

async function isImageAvailable(url, timeoutMs) {
  if (timeoutMs === undefined) {
    return probeImage(url);
  }
  // Abort the request at the deadline where AbortController exists; where it
  // does not, the deadline still ends the wait and the request runs on.
  const controller =
    typeof AbortController === "function" ? new AbortController() : undefined;
  let timer;
  const deadline = new Promise((resolve) => {
    timer = setTimeout(() => {
      if (controller) controller.abort();
      resolve(false);
    }, timeoutMs);
  });
  try {
    return await Promise.race([
      probeImage(url, controller && controller.signal),
      deadline,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function selectLogo() {
  const logoUrl = `${window.location.origin}/fastly/logo`;
  // Not /fastly/logo-dark: customer configs that match /fastly/logo without
  // anchoring would rewrite that path to the light logo.
  const darkLogoUrl = `${window.location.origin}/fastly/dark-logo`;
  const isDarkMode = isDarkPalette();

  // Start both probes together so a missing dark variant costs no extra
  // round-trip, but wait on /fastly/logo only when the dark variant is
  // unavailable: a slow light route must not hold up a usable dark logo.
  // isImageAvailable never rejects, so leaving logoProbe unawaited is safe.
  const logoProbe = isImageAvailable(logoUrl);
  const hasDarkLogo =
    isDarkMode &&
    (await isImageAvailable(darkLogoUrl, DARK_LOGO_PROBE_TIMEOUT_MS));

  if (hasDarkLogo) {
    return { src: darkLogoUrl, isCustomerLogo: true, needsBackdrop: false };
  }
  if (await logoProbe) {
    // /fastly/logo predates dark mode and was designed for a light page, so
    // in dark mode it is shown on a light card rather than on the dark
    // background directly. Customers opt out by serving /fastly/dark-logo.
    return { src: logoUrl, isCustomerLogo: true, needsBackdrop: isDarkMode };
  }
  return {
    src: `${_errorsBasePath}/assets/fastlyLogoError.svg`,
    isCustomerLogo: false,
    needsBackdrop: false,
  };
}

// Unlike challengeUI.ts this does not cache the selection: handleScriptError
// builds the logo once per page.
async function fetchAndCreateLogo() {
  const { src, isCustomerLogo, needsBackdrop } = await selectLogo();

  const fastlyLogo = document.createElement("img");
  fastlyLogo.src = src;
  fastlyLogo.id = "fastlyLogo";
  fastlyLogo.alt = isCustomerLogo ? _t("companyLogoAlt") : _t("fastlyLogoAlt");

  if (isCustomerLogo) {
    fastlyLogo.style.display = "block";
    fastlyLogo.style.width = "auto";
    fastlyLogo.style.height = "75px";
    fastlyLogo.style.margin = "0 auto";
  } else {
    fastlyLogo.style.display = "block";
    fastlyLogo.style.height = "40px";
  }

  if (needsBackdrop) {
    // content-box keeps the logo itself at 75px; the padding sits outside it.
    fastlyLogo.style.boxSizing = "content-box";
    fastlyLogo.style.padding = "8px 12px";
    fastlyLogo.style.backgroundColor = "#ffffff";
    fastlyLogo.style.borderRadius = "8px";
  }

  return fastlyLogo;
}
