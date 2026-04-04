const { rules } = require('./webpack.rules');

const mainConfig = {
  entry: './src/main.ts',
  module: { rules },
  resolve: {
    extensions: ['.js', '.ts', '.jsx', '.tsx', '.css', '.json'],
  },
};

module.exports = mainConfig;
