'use strict';

// Per-app identity and configuration for Nine Men's Morris.
const NmmConfig = {
  id: 'nine-mens-morris',
  publicUrl: 'https://peterkuo.github.io/nine-mens-morris/',
  shortUrlLabel: 'peterkuo.github.io/nine-mens-morris',
  downloadPrefix: 'nine-mens-morris',
  levels: [1, 2, 3, 4, 5, 6],
  defaultLevel: 3
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = NmmConfig;
}
