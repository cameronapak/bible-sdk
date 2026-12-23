"""Extract the general topics and printed references from Berean Bible Index."""
import json
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile


def extract(workbook):
    strings = [''.join(item.itertext()) for item in ET.fromstring(workbook.read('xl/sharedStrings.xml'))]
    topics = []
    source = None
    with workbook.open('xl/worksheets/sheet1.xml') as sheet:
        for _, row in ET.iterparse(sheet):
            if not row.tag.endswith('}row'):
                continue
            cells = {}
            for cell in row:
                value = cell.findtext('{*}v', '')
                cells[cell.get('r')[0]] = strings[int(value)] if cell.get('t') == 's' else value
            number = int(row.get('r'))
            row.clear()
            if number <= 3:
                if number == 3 and [cells[k] for k in 'BCE'] != ['Source', 'Topic', 'Verse']:
                    raise ValueError('Unexpected workbook columns')
                continue
            if cells.get('B'):
                source = cells['B']
                if source == 'Top':
                    topics.append((cells['C'], []))
            elif source == 'Top':
                topics[-1][1].append(cells['E'])
    return topics


if __name__ == '__main__':
    with ZipFile(sys.argv[1]) as book:
        json.dump(extract(book), sys.stdout)
