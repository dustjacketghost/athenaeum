# Icon licenses

The drawings in `icons.json` come from these families, through the Iconify icon sets
(https://github.com/iconify/icon-sets). They are redrawn only in colour (they follow the text
colour) and, for coolicons and Kubai Icons, in line weight (2 thinned to 1.5; Iconaut 1.75 to 1.5).

| Family      | Author              | Source                                                   | License   |
| ----------- | ------------------- | -------------------------------------------------------- | --------- |
| Huge Icons  | Hugeicons           | https://github.com/hugeicons/hugeicons                   | MIT       |
| IconOven    | Appic Marketing     | https://iconoven.com/icons                               | MIT       |
| Iconaut     | Iconaut             | https://github.com/iconaut-design/icons                  | MIT       |
| coolicons   | Kryston Schwarze    | https://github.com/krystonschwarze/coolicons             | MIT       |
| Myna UI     | Praveen Juge        | https://github.com/praveenjuge/mynaui-icons              | MIT       |
| Kubai Icons | Kubai087            | https://github.com/kubai087/kubai-icons                  | MIT       |
| Solar       | 480 Design          | https://www.figma.com/community/file/1166831539721848736 | CC BY 4.0 |
| Lucide      | Lucide Contributors | https://lucide.dev                                       | ISC       |
| Athenaeum   | this project        | `drawn.json`                                             | AGPL-3.0  |

Two drawings in `drawn.json` are changed copies of other families' icons: `hot` from Boxicons
(https://github.com/box-icons/boxicons-core, MIT) and `protect` from IconPark
(https://github.com/bytedance/IconPark, Apache-2.0). Their license texts are in `NOTICES.txt`
under the Athenaeum entry.

Solar is licensed under Creative Commons Attribution 4.0 International
(https://creativecommons.org/licenses/by/4.0/). The app credits it in About.

## License texts

`NOTICES.txt` holds each family's own copyright line and license text, taken from the family's own
project. The build copies it into the website as `/icon-licenses.txt`, and About links to it, so
every copy of the website carries the notices the MIT and ISC licenses ask for. When a new family
is chosen, add its entry there: `apply.spec.mjs` fails until every family in `choices.json` has
one.
