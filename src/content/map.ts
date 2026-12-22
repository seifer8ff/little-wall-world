// The valley, drawn as text so it can be edited by hand. 35 columns, 22 rows.
//
//   M m  mountains        ~  lake and river     T  tree
//   V    volcano          .  open ground        #  path
//   S    shed             W  well   F  hearth
//   f    field            g  grave plot         =  fence
//   o    wood pile        d  dock
//
// Houses aren't on the map. The family builds them, and they fall down again.
export const KINDS = [
  'MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM',
  'MMMMMMMMMMMMMMMMMMMMMMMMMMVVVVMMMMM',
  'mmmmmmmm..mmmmmmmmmmmmmmmmVVVV.....',
  'mmmmmmmm..mmmmmmmmmmmmmmmmVVVV.mmmm',
  'TTTTTTTTT..T.~TTTTTT.TT...VVVVTmmmm',
  'TTTTT.TT....~~T............TTT.....',
  'TTT.TTTT..~~~TT..........TT.T.T....',
  '.TT...T..~~~TTT..........TTTT.T....',
  'TTTTT....~~TTTT.........T..T.T.....',
  'TTTT.....~~.TTTT..........T........',
  '..T.......~..TTTT.....====......TT.',
  'TTT........~..TToo...............TT',
  'TT..........~~.T..W.#FS..........TT',
  '......~~~...~~#######......ggggg...',
  '...~~~~~~~~..~~.....#######ggggg...',
  '.~~~~~~~~~~~.~~.....#......ggggg...',
  '.~~~~~~~~~~~~~......#......ggggg...',
  '.~~~~~~~~~~~~~....fffffff..TTTTT...',
  '.~~~~~~~~~~~ddd...fffffff.TTTTT....',
  '..~~~~~~~~~~~~~...fffffffTTTTTTT...',
  '..~~~~~~~~~~~~....fffffffTTTTTTT...',
  'TT~~~~~~~~~~~.......TTTTTTTTT......',
]

// Height of each tile, in half steps: '8' is the normal waterline, lower is
// under water, higher is dry land. The water system floods from the bottom up.
export const HEIGHTS = [
  'wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww',
  'wwwwwwwwuvwwwwwwwwwwwwwwwwwwwwwwwww',
  'wwwwwwwwstwwwwwwwwwwwwwwwwwwwwwwwww',
  'ssrqnljhgedb978abdfhjmoqqswwwwwwwww',
  'qqpomkigeca8779bdfhilnqrsuwwwwwwwww',
  'ooomkifdb97579bdfhiknprtvvwwwwwwwww',
  'mmmkjgdb97568acfhjkmoqrstuvwwwwwwww',
  'kkkjhfca8668acegikmnopqrstuuvwwwwww',
  'ihhhhfca8779bdfgijwwwwwqrrstuvwwwww',
  'gfffffdba879bcefwwwwwwwwwqrstuwwwww',
  'edddddccba868acdwwwwwwwwwprstuvwwww',
  'dcbbbaa9aaa8679wwwwwwwwwwwqwwwvwwww',
  'bba9887778897689wwwwwwwwwwwwwwwwwww',
  'a987765556788768wwwwwwwwwwwwwwwwwww',
  '9766544345668778acwwwwwkwwwwwwwwwww',
  '8654322223457799abdfghjjkwwwwwwwvww',
  '86532100013457889bcefhijkwwwwwwwvww',
  '87531000001346789bcefhijkmmwwwrtuww',
  '9863200000134578abcefhijlmnnoqrtuww',
  '9864321112345789abdefhijlmnopqstuww',
  '98765433345679aabcdfghijkmnpqstuvww',
]
