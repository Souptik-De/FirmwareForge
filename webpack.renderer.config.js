const { rules } = require('./webpack.rules');
const MonacoWebpackPlugin = require('monaco-editor-webpack-plugin');

const rendererConfig = {
  module: {
    rules: [
      ...rules,
      {
        test: /\.css$/,
        use: [{ loader: 'style-loader' }, { loader: 'css-loader' }],
      },
      {
        test: /\.ttf$/,
        use: ['file-loader'],
      },
      {
        test: /\.(png|jpe?g|gif|svg)$/,
        type: 'asset/resource',
      },
    ],
  },
  plugins: [
    new MonacoWebpackPlugin({
      languages: ['cpp', 'c'],
    }),
  ],
  resolve: {
    extensions: ['.js', '.ts', '.jsx', '.tsx', '.css'],
  },
  output: {
    filename: '[name].js',
    path: require('path').resolve(__dirname, '.webpack', 'renderer'),
  },
};

module.exports = rendererConfig;
