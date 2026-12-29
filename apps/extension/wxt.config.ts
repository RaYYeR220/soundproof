import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: ({ mode }) => ({
    name: 'Soundproof',
    description: 'Sign ASL to websites that only listen. You check the English, the site hears it.',
    minimum_chrome_version: '116',
    // Keeps the extension's address the same on every computer, so our server can recognise it.
    key: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAvBAPXZTX/ijeNP7ubt4sO+8QoQfbTADlhbP7Rz5saTH/koUIUkTqmJCADlEMehnYfaEFkTk9gb4clvIrsnhgw3RzVHAbfFevjmmmz6YUr628Sa1vL82VnRAVsRieytnEtbUHvFT7Rz45fNv4DlTGfnjEOB65UMA0ty6cFksNAeaOkQK9AozlLeaXa7NiORsCgZbsmmZLhee38wXaTVi0awcOdiEtp5S1S1yl9NNMAElYr63he682DF+IHwpxAXesxNFp+C5+FphVRfWscWObn8+uJQtHiKvpCYARwtWAclor5JRTVuIuOz3uTHQSlDDi2EjRWVPHjHSjAaEwKXgHiQIDAQAB',
    // Nothing runs anywhere until the person clicks the icon on a tab.
    permissions: ['activeTab', 'scripting', 'sidePanel', 'storage'],
    // Asked for one site at a time, by name.
    optional_host_permissions: ['https://*/*', 'http://*/*'],
    ...(mode === 'test' && { host_permissions: ['http://127.0.0.1/*', 'http://localhost/*', 'https://*/*'] }),
    action: { default_title: 'Sign to this site' },
  }),
});
