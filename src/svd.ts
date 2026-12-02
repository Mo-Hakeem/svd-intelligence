// Minimal SVD index for hover/completion — name/description/bitfield lookup.
export interface SvdField { name: string; description: string; lsb?: number; msb?: number }
export interface SvdRegister { name: string; description: string; offset?: string; fields: SvdField[] }
export interface SvdPeripheral { name: string; description: string; baseAddress?: string; registers: SvdRegister[] }
export interface SvdIndex {
  device?: string; svdPath: string;
  peripherals: Map<string, SvdPeripheral>;
  registers: Map<string, { peripheral: string; reg: SvdRegister }>; // "PERIPH.REG"
}

function textOf(xml: string, tag: string): string {
  const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(xml);
  if (!m) return '';
  return m[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').trim();
}

// Extract <peripheral>...</peripheral> blocks via tag-depth scan.
function blocks(xml: string, tag: string): string[] {
  const out: string[] = [];
  const open = `<${tag}`;
  let i = 0;
  while ((i = xml.indexOf(open, i)) >= 0) {
    // ensure it's the exact tag open (next char '>' or space)
    const after = xml[i + open.length];
    if (after !== '>' && after !== ' ' && after !== '\n' && after !== '\r' && after !== '\t') { i += open.length; continue; }
    let depth = 0, j = i;
    const re = new RegExp(`<\\/?${tag}[^>]*>`, 'g');
    re.lastIndex = i;
    let m: RegExpExecArray | null;
    while ((m = re.exec(xml))) {
      depth += m[0].startsWith('</') ? -1 : 1;
      if (depth === 0) { out.push(xml.slice(i, m.index + m[0].length)); j = m.index + m[0].length; break; }
    }
    i = j > i ? j : i + open.length;
  }
  return out;
}

export function parseSvd(xml: string, svdPath: string): SvdIndex {
  const index: SvdIndex = { svdPath, peripherals: new Map(), registers: new Map() };
  const dev = /<device>\s*<name>([^<]+)<\/name>/.exec(xml);
  if (dev) index.device = dev[1].trim();

  for (const pb of blocks(xml, 'peripheral')) {
    const name = textOf(pb, 'name');
    if (!name) continue;
    const periph: SvdPeripheral = {
      name, description: textOf(pb, 'description'),
      baseAddress: /<baseAddress>([^<]+)</.exec(pb)?.[1]?.trim(),
      registers: [],
    };
    for (const rb of blocks(pb, 'register')) {
      const rname = textOf(rb, 'name');
      if (!rname) continue;
      const reg: SvdRegister = {
        name: rname, description: textOf(rb, 'description'),
        offset: /<addressOffset>([^<]+)</.exec(rb)?.[1]?.trim(),
        fields: [],
      };
      for (const fb of blocks(rb, 'field')) {
        const fname = textOf(fb, 'name');
        if (!fname) continue;
        reg.fields.push({
          name: fname, description: textOf(fb, 'description'),
          lsb: /<lsb>(\d+)</.exec(fb) ? parseInt(/<lsb>(\d+)</.exec(fb)![1], 10) : undefined,
          msb: /<msb>(\d+)</.exec(fb) ? parseInt(/<msb>(\d+)</.exec(fb)![1], 10) : undefined,
        });
      }
      periph.registers.push(reg);
      index.registers.set(`${name}.${rname}`, { peripheral: name, reg });
    }
    index.peripherals.set(name, periph);
  }
  return index;
}
