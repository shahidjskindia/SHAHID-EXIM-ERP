/* Public browser integration configuration. Never place API secrets here. */
window.SHAHID_BROWSER_CONFIG = window.SHAHID_BROWSER_CONFIG || {
  apiBaseUrl: "", // Set to the HTTPS URL of the separately hosted backend.
  getAccessToken: function () {
    // Connect this to a server-issued, short-lived JWT from the ERP's verified login.
    // The existing browser-only local login does not provide server-verifiable identity.
    return window.getShahidApiToken ? window.getShahidApiToken() : "";
  }
};
