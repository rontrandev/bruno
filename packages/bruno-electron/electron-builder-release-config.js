// Release builds do not use the upstream signing and publishing credentials.
const base = require('./electron-builder-config');

module.exports = {
  ...base,
  afterSign: null,
  publish: null,
  npmRebuild: true,
  mac: { ...base.mac, identity: null, requirements: null, notarize: false },
  win: { ...base.win, signtoolOptions: null }
};
