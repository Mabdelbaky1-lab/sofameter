import assert from 'node:assert/strict';
import { test } from 'node:test';
import { licencesOf } from './licences.ts';

const FILE = `# What this page is made of

The page is under one licence, see LICENSE.

## Programs

### saw 1.2.0

It cuts. A long sentence
goes on here. https://example.org/saw

\`\`\`text
Copyright (c) A. Smith

   Do with it
what you want.
\`\`\`

### Screws

\`\`\`text
Copyright (c) B. Smith
\`\`\`

## Fonts

They lie in \`src/fonts\`.

### Round 2.0

\`\`\`text
### Not a title
\`\`\`
`;

test('every part of THIRD-PARTY.md with its licence, line by line', () => {
  assert.deepEqual(licencesOf(FILE), [
    { name: 'saw 1.2.0', use: 'It cuts. A long sentence goes on here. https://example.org/saw', licence: 'Copyright (c) A. Smith\n\n   Do with it\nwhat you want.' },
    { name: 'Screws', use: '', licence: 'Copyright (c) B. Smith' },
    { name: 'Round 2.0', use: '', licence: '### Not a title' },
  ]);
});

test('nothing yet', () => { assert.deepEqual(licencesOf(''), []); });
