// The app installs its own node_modules (Expo pins React Native's React version, which differs
// from the web app's), so Metro is told where the linked shared package lives.
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const sharedRoot = path.resolve(__dirname, "../../packages/shared");

config.watchFolders = [...(config.watchFolders ?? []), sharedRoot];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, "node_modules")];
config.resolver.extraNodeModules = { "@app/shared": sharedRoot };

module.exports = config;
