import type { AbdbBook } from './audiobookdb.types';

/** Made-up records in the shape AudiobookDB answers with. */
export function sampleBook(): AbdbBook {
  return {
    id: 'bk0000000001',
    title: 'The Quiet Orchard',
    subtitle: 'A Novel',
    description: '<p>A <b>quiet</b> story &amp; a long summer.</p><p>Second paragraph.<br>Same paragraph, new line.</p>',
    people: [
      {
        person: {
          id: 'pe0000000001',
          name: 'Mara Ellison',
        },
        role: {
          name: 'Author',
        },
      },
      {
        person: {
          id: 'pe0000000002',
          name: 'Theo Grant',
        },
        role: {
          name: 'Author',
        },
      },
      {
        person: {
          id: 'pe0000000001',
          name: 'Mara Ellison',
        },
        role: {
          name: 'Author',
        },
      },
      {
        person: {
          id: 'pe0000000009',
          name: 'Ruth Lane',
        },
        role: {
          name: 'Translator',
        },
      },
    ],
    genres: [
      {
        title: 'Literary Fiction',
      },
      {
        name: 'Family Life',
      },
      {
        title: 'Literary Fiction',
      },
    ],
    series: [
      {
        series: {
          id: 'se0000000001',
          title: 'Orchard Seasons',
        },
        position: {
          status: 'present',
          label: '2',
        },
      },
      {
        series: {
          id: 'se0000000002',
          title: 'Valley Stories',
        },
        position: {
          status: 'absent',
          label: null,
        },
      },
    ],
    coverImage: {
      url: 'https://cdn.audiobookdb.org/abc123bookcover',
      width: 1000,
      height: 1500,
    },
    releases: [
      {
        id: 'rl0000000001',
        book: {
          id: 'bk0000000001',
        },
        people: [
          {
            person: {
              id: 'pe0000000003',
              name: 'Nadia Cole',
            },
            role: {
              name: 'Narrator',
            },
          },
        ],
        publishers: [
          {
            id: 'pu0000000001',
            name: 'Harbor Audio, Inc.',
            creditedName: 'Harbor Audio',
          },
        ],
        releaseDate: '2021-03-09T00:00:00.000Z',
        language: {
          name: 'English',
        },
        disambiguation: 'unabridged',
        coverImage: {
          url: 'https://cdn.audiobookdb.org/def456releasecover',
        },
      },
      {
        id: 'rl0000000002',
        book: {
          id: 'bk0000000001',
        },
        people: [
          {
            person: {
              id: 'pe0000000004',
              name: 'Owen Brooks',
            },
            role: {
              name: 'Narrator',
            },
          },
          {
            person: {
              id: 'pe0000000005',
              name: 'Iris Moon',
            },
            role: {
              name: 'Narrator',
            },
          },
        ],
        publisher: {
          id: 'pu0000000002',
          name: 'Northlight Audio',
        },
        releaseDate: '2023-11-01',
        language: {
          name: 'German',
        },
      },
      {
        id: 'rl0000000002',
        book: {
          id: 'bk0000000001',
        },
      },
      {
        id: 'rl0000000099',
        book: {
          id: 'bk0000000777',
        },
      },
    ],
  };
}
