import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { page } from 'vitest/browser';
import SearchableSelect, { type SelectOption } from '../src/components/SearchableSelect';
import { a11yViolations } from '../src/testing';
import { flush, keydown, mousedown, mouseover, typeInto } from './helpers';

// Behavior tests driven through the REAL React wrapper (the feature RSP exposes), asserting observable
// DOM - so they survive the eventual move of SearchableDropdown.js's logic into SearchableSelect.tsx.
// Both modes of the component live here: single-select first, then the `multiple` mode (chips, checkbox
// options) and the per-option icon / indent props. Features reachable only through the class (build mode,
// editable mode, ...) stay covered in SearchableDropdown.test.ts.

const OPTIONS: SelectOption[] = [
  { id: 'a', name: 'First' },
  { id: 'b', name: 'Second' },
  { id: 'c', name: 'Third' },
];

// Controlled host mirroring how consumers use the component (value + onChange feedback loop).
function Controlled(props: {
  initial?: string;
  options?: SelectOption[];
  allowEmpty?: boolean;
  disabled?: boolean;
  placeholder?: string;
  searchable?: boolean;
  onValue?: (v: string) => void;
}) {
  const {
    initial = 'a',
    options = OPTIONS,
    allowEmpty = false,
    disabled = false,
    placeholder = '',
    searchable,
    onValue,
  } = props;
  const [value, setValue] = useState(initial);
  return (
    <div className="sbb-ui" style={{ width: 240, padding: 16 }}>
      <SearchableSelect
        value={value}
        onChange={(v) => {
          setValue(v);
          onValue?.(v);
        }}
        options={options}
        allowEmpty={allowEmpty}
        disabled={disabled}
        placeholder={placeholder}
        searchable={searchable}
      />
    </div>
  );
}

// Grows its option list on a button click - exercises the real "options prop changes" path.
function GrowableHost() {
  const [opts, setOpts] = useState<SelectOption[]>([
    { id: 'a', name: 'First' },
    { id: 'b', name: 'Second' },
  ]);
  const [value, setValue] = useState('a');
  return (
    <div className="sbb-ui">
      <button type="button" data-testid="add-gamma" onClick={() => setOpts((o) => [...o, { id: 'c', name: 'Third' }])}>
        add
      </button>
      <SearchableSelect value={value} onChange={setValue} options={opts} />
    </div>
  );
}

// Multi-select host: the same component, the array-shaped contract.
function MultiControlled(props: {
  initial?: string[];
  options?: SelectOption[];
  placeholder?: string;
  loading?: boolean;
  onValues?: (v: string[]) => void;
}) {
  const { initial = [], options = OPTIONS, placeholder = '', loading = false, onValues } = props;
  const [values, setValues] = useState<string[]>(initial);
  return (
    <div className="sbb-ui" style={{ width: 240, padding: 16 }}>
      <SearchableSelect
        multiple
        value={values}
        onChange={(v) => {
          setValues(v);
          onValues?.(v);
        }}
        options={options}
        placeholder={placeholder}
        loading={loading}
      />
      <button type="button" data-testid="select-bc" onClick={() => setValues(['b', 'c'])}>
        pick b + c
      </button>
    </div>
  );
}

const q = <T extends Element>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`not found: ${sel}`);
  return el;
};
const trigger = () => q<HTMLInputElement>('.searchable-dropdown .sd-trigger');
const container = () => q<HTMLElement>('.searchable-dropdown');
const wrappedSelect = () => q<HTMLSelectElement>('select');
const searchBox = () => q<HTMLInputElement>('.sd-portal .search-box');
const options = () => Array.from(document.querySelectorAll<HTMLElement>('.sd-portal .items .option'));
const labels = () => options().map((o) => (o.textContent ?? '').trim());
const optionByText = (text: string): HTMLElement => {
  const found = options().find((o) => (o.textContent ?? '').trim() === text);
  if (!found) throw new Error(`option not found: ${text}`);
  return found;
};

const multiTrigger = () => q<HTMLElement>('.searchable-dropdown .sd-trigger-multi');
const chips = () => Array.from(document.querySelectorAll<HTMLElement>('.sd-chip .sd-chip-label'));
const chipLabels = () => chips().map((c) => (c.textContent ?? '').trim());
// Fires Backspace and returns whether it was cancelled. The dropdown cancels it only when it removes a chip.
const backspace = (node: Element): boolean =>
  !node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }));

async function mount(props: Parameters<typeof Controlled>[0] = {}): Promise<void> {
  render(<Controlled {...props} />);
  await vi.waitFor(() => expect(document.querySelector('.searchable-dropdown .sd-trigger')).not.toBeNull());
}

async function mountMulti(props: Parameters<typeof MultiControlled>[0] = {}): Promise<void> {
  render(<MultiControlled {...props} />);
  await vi.waitFor(() => expect(document.querySelector('.searchable-dropdown .sd-trigger-multi')).not.toBeNull());
}

afterEach(() => {
  cleanup();
  document.querySelectorAll('.sd-portal').forEach((el) => el.remove());
});

describe('SearchableSelect (React wrapper, single-select)', () => {
  it('upgrades the native <select> into the shared SearchableDropdown and shows the selected label', async () => {
    // Behavior only; the appearance of this control is covered in SearchableSelect.visual.test.tsx.
    await mount({ initial: 'a' });
    expect(trigger()).toHaveValue('First');
  });

  it('opens on trigger mousedown and closes on a second mousedown', async () => {
    await mount();
    mousedown(trigger());
    expect(container().classList.contains('open')).toBe(true);
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    mousedown(trigger());
    expect(container().classList.contains('open')).toBe(false);
  });

  it('closes when the user clicks outside the control and portal', async () => {
    await mount();
    mousedown(trigger());
    expect(container().classList.contains('open')).toBe(true);
    mousedown(document.body);
    expect(container().classList.contains('open')).toBe(false);
  });

  it('selecting an option fires onChange with its id, updates the trigger, and closes', async () => {
    const onValue = vi.fn();
    await mount({ onValue });
    mousedown(trigger());
    mousedown(optionByText('Second'));
    expect(onValue).toHaveBeenCalledWith('b');
    expect(trigger()).toHaveValue('Second');
    expect(container().classList.contains('open')).toBe(false);
  });

  it('allowEmpty with an empty value shows a blank trigger (no auto-selected first option)', async () => {
    // The wrapper renders a hidden empty <option value="">, so "unselected" is that empty option
    // (value ''), and the trigger must stay blank rather than auto-selecting the first real option.
    await mount({ initial: '', allowEmpty: true, placeholder: 'Select...' });
    expect(wrappedSelect().value).toBe('');
    expect(trigger()).toHaveValue('');
  });

  it('reflects the disabled prop onto the container and does not open', async () => {
    await mount({ disabled: true });
    expect(container().classList.contains('disabled')).toBe(true);
    mousedown(trigger());
    expect(container().classList.contains('open')).toBe(false);
  });

  it('filters the option list as the user types in the search box', async () => {
    await mount();
    mousedown(trigger());
    typeInto(searchBox(), 'seco');
    expect(labels()).toEqual(['Second']);
  });

  it('renders the search box by default', async () => {
    // `searchable` is omitted by the host, so this asserts the default and not a passed-through true.
    await mount();
    mousedown(trigger());
    expect(document.querySelector('.sd-portal .search-box')).not.toBeNull();
  });

  it('searchable={false} drops the search box but keeps the list usable', async () => {
    // The short-list case: filtering three items is only noise, so the popup opens straight onto the
    // options and the keyboard is driven from the trigger instead of the (absent) search box.
    const onValue = vi.fn();
    await mount({ searchable: false, onValue });
    mousedown(trigger());
    expect(document.querySelector('.sd-portal .search-box')).toBeNull();
    expect(labels()).toEqual(['First', 'Second', 'Third']);
    mousedown(optionByText('Second'));
    expect(onValue).toHaveBeenCalledWith('b');
    expect(trigger()).toHaveValue('Second');
  });

  it('searchable={false} still selects the highlighted option via ArrowDown + Enter', async () => {
    const onValue = vi.fn();
    await mount({ searchable: false, onValue });
    mousedown(trigger());
    keydown(trigger(), 'ArrowDown');
    const active = q<HTMLElement>('.sd-portal .items .option.active');
    const expectedId = OPTIONS.find((o) => o.name === (active.textContent ?? '').trim())!.id;
    keydown(trigger(), 'Enter');
    expect(onValue).toHaveBeenCalledWith(expectedId);
    expect(container().classList.contains('open')).toBe(false);
  });

  it('selects the highlighted option via ArrowDown + Enter and closes', async () => {
    const onValue = vi.fn();
    await mount({ onValue });
    mousedown(trigger());
    keydown(searchBox(), 'ArrowDown');
    const active = q<HTMLElement>('.sd-portal .items .option.active');
    const activeLabel = (active.textContent ?? '').trim();
    const expectedId = OPTIONS.find((o) => o.name === activeLabel)!.id;
    keydown(searchBox(), 'Enter');
    expect(onValue).toHaveBeenCalledWith(expectedId);
    expect(container().classList.contains('open')).toBe(false);
  });

  it('closes on Escape', async () => {
    await mount();
    mousedown(trigger());
    expect(container().classList.contains('open')).toBe(true);
    keydown(searchBox(), 'Escape');
    expect(container().classList.contains('open')).toBe(false);
  });

  it('opens from the closed trigger on ArrowDown', async () => {
    await mount();
    expect(container().classList.contains('open')).toBe(false);
    keydown(trigger(), 'ArrowDown');
    expect(container().classList.contains('open')).toBe(true);
  });

  it('without allowEmpty, an empty value displays the first option (native-select mimic)', async () => {
    // A native <select> never stays blank, and the control mimics that: with an empty value and no
    // allowEmpty, the trigger falls back to showing the first option. Note it does NOT fire onChange back
    // to React (state stays ''), which is exactly why consumers pass allowEmpty to keep the trigger blank
    // (contrast the allowEmpty test above). Documented behavior, not a bug.
    await mount({ initial: '', allowEmpty: false });
    expect(trigger()).toHaveValue('First');
  });

  it('exposes ARIA combobox/listbox semantics', async () => {
    await mount();
    const t = trigger();
    expect(t.getAttribute('role')).toBe('combobox');
    expect(t.getAttribute('aria-haspopup')).toBe('listbox');
    expect(t.getAttribute('aria-expanded')).toBe('false');
    mousedown(t);
    expect(t.getAttribute('aria-expanded')).toBe('true');
    expect(q('.sd-portal .items').getAttribute('role')).toBe('listbox');
    expect(options()[0].getAttribute('role')).toBe('option');
  });

  it('names the trigger from a <label> wrapped around the component', async () => {
    render(
      <div className="sbb-ui" data-testid="labelled">
        <label>
          <span>Direction:</span>
          <SearchableSelect value="a" onChange={() => undefined} options={OPTIONS} searchable={false} />
        </label>
      </div>,
    );
    await vi.waitFor(() => expect(document.querySelector('.searchable-dropdown .sd-trigger')).not.toBeNull());
    expect(trigger()).toHaveAccessibleName('Direction:');
    // What a screen reader is given, for a reviewer to read: a pixel reference cannot show a name.
    await expect.element(page.getByTestId('labelled')).toMatchAriaInlineSnapshot(`
      - text: "Direction:"
      - combobox "Direction:": First
    `);
  });

  it('re-extracts items when the options prop changes (MutationObserver)', async () => {
    render(<GrowableHost />);
    await vi.waitFor(() => expect(document.querySelector('.searchable-dropdown .sd-trigger')).not.toBeNull());
    mousedown(trigger());
    expect(labels()).toEqual(['First', 'Second']);
    mousedown(trigger()); // close

    q<HTMLButtonElement>('[data-testid="add-gamma"]').click();
    await flush();

    mousedown(trigger());
    expect(labels()).toEqual(['First', 'Second', 'Third']);
  });

  it('Backspace on the trigger keeps the value', async () => {
    const onValue = vi.fn();
    await mount({ initial: 'b', allowEmpty: true, onValue });
    expect(backspace(trigger())).toBe(false);
    expect(onValue).not.toHaveBeenCalled();
    expect(trigger()).toHaveValue('Second');
  });
});

describe('SearchableSelect (React wrapper, multi-select)', () => {
  it('renders the placeholder while nothing is selected', async () => {
    await mountMulti({ placeholder: 'All items' });
    expect(chipLabels()).toEqual([]);
    expect(q('.sd-trigger-multi .sd-placeholder').textContent).toBe('All items');
  });

  it('renders one chip per selected value, in option order', async () => {
    await mountMulti({ initial: ['c', 'a'] });
    // The chips follow the option list, not the order the values were passed in.
    expect(chipLabels()).toEqual(['First', 'Third']);
  });

  it('checking an option adds it to the value list and keeps the popup open', async () => {
    const onValues = vi.fn();
    await mountMulti({ initial: ['a'], onValues });
    mousedown(multiTrigger());
    mousedown(optionByText('Second'));
    expect(onValues).toHaveBeenCalledWith(['a', 'b']);
    // Picking one of several is the normal case, so the list stays open (unlike single-select).
    expect(container().classList.contains('open')).toBe(true);
    await vi.waitFor(() => expect(chipLabels()).toEqual(['First', 'Second']));
  });

  it('checking a selected option again removes it from the value list', async () => {
    const onValues = vi.fn();
    await mountMulti({ initial: ['a', 'b'], onValues });
    mousedown(multiTrigger());
    mousedown(optionByText('First'));
    expect(onValues).toHaveBeenCalledWith(['b']);
  });

  it('renders the popup options as checkboxes reflecting the selection', async () => {
    await mountMulti({ initial: ['b'] });
    mousedown(multiTrigger());
    const boxes = options().map((o) => o.querySelector<HTMLElement>('.sd-checkbox')!);
    expect(boxes.map((b) => b.classList.contains('checked'))).toEqual([false, true, false]);
    expect(options().map((o) => o.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
  });

  // An RSP patch to the vendored dropdown: a real checkbox inside role="option" is a control nested in a
  // control, announced apart from its option and with no name of its own.
  it('draws the checkmark without a form control, hidden from assistive technology', async () => {
    await mountMulti({ initial: ['b'] });
    mousedown(multiTrigger());
    expect(document.querySelectorAll('.sd-portal .option input')).toHaveLength(0);
    expect(options().every((o) => o.querySelector('.sd-checkbox')!.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it('removing a chip drops that value and leaves the others', async () => {
    const onValues = vi.fn();
    await mountMulti({ initial: ['a', 'b'], onValues });
    mousedown(q<HTMLElement>('.sd-chip .sd-chip-remove'));
    expect(onValues).toHaveBeenCalledWith(['b']);
    await vi.waitFor(() => expect(chipLabels()).toEqual(['Second']));
  });

  it('Backspace on the closed trigger removes the last chip', async () => {
    const onValues = vi.fn();
    await mountMulti({ initial: ['a', 'b', 'c'], onValues });
    expect(backspace(multiTrigger())).toBe(true);
    expect(onValues).toHaveBeenCalledWith(['a', 'b']);
    expect(Array.from(wrappedSelect().selectedOptions).map((o) => o.value)).toEqual(['a', 'b']);
    await vi.waitFor(() => expect(chipLabels()).toEqual(['First', 'Second']));
    expect(container().classList.contains('open')).toBe(false);
  });

  it('Backspace does nothing while nothing is selected', async () => {
    const onValues = vi.fn();
    await mountMulti({ placeholder: 'All items', onValues });
    expect(backspace(multiTrigger())).toBe(false);
    expect(onValues).not.toHaveBeenCalled();
    expect(q('.sd-trigger-multi .sd-placeholder').textContent).toBe('All items');
  });

  it('Backspace does nothing while the control is disabled', async () => {
    const onValues = vi.fn();
    await mountMulti({ initial: ['a'], loading: true, onValues });
    expect(backspace(multiTrigger())).toBe(false);
    expect(onValues).not.toHaveBeenCalled();
    expect(chipLabels()).toEqual(['First']);
  });

  it('Backspace in the empty search box of the open popup removes the last chip', async () => {
    const onValues = vi.fn();
    await mountMulti({ initial: ['a', 'c'], onValues });
    mousedown(multiTrigger());
    expect(backspace(searchBox())).toBe(true);
    expect(onValues).toHaveBeenCalledWith(['a']);
    await vi.waitFor(() => expect(chipLabels()).toEqual(['First']));
    // The popup stays open and its checkmarks follow the selection.
    expect(container().classList.contains('open')).toBe(true);
    expect(options().map((o) => o.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
  });

  it('Backspace twice in the open popup keeps its checkmarks in step with the chips', async () => {
    const onValues = vi.fn();
    await mountMulti({ initial: ['a', 'b', 'c'], onValues });
    mousedown(multiTrigger());
    expect(backspace(searchBox())).toBe(true);
    expect(backspace(searchBox())).toBe(true);
    expect(onValues).toHaveBeenLastCalledWith(['a']);
    await vi.waitFor(() => expect(chipLabels()).toEqual(['First']));
    expect(options().map((o) => o.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
  });

  it('Backspace on the trigger of an open, filtered popup removes the last chip and keeps the filter', async () => {
    const onValues = vi.fn();
    await mountMulti({ initial: ['a', 'c'], onValues });
    mousedown(multiTrigger());
    typeInto(searchBox(), 'Th');
    expect(backspace(multiTrigger())).toBe(true);
    expect(onValues).toHaveBeenCalledWith(['a']);
    await vi.waitFor(() => expect(chipLabels()).toEqual(['First']));
    expect(labels()).toEqual(['Third']);
    expect(options().map((o) => o.getAttribute('aria-selected'))).toEqual(['false']);
  });

  it('Backspace in a search box with text edits the query, not the selection', async () => {
    const onValues = vi.fn();
    await mountMulti({ initial: ['a', 'c'], onValues });
    mousedown(multiTrigger());
    typeInto(searchBox(), 'Th');
    expect(backspace(searchBox())).toBe(false);
    expect(onValues).not.toHaveBeenCalled();
    expect(chipLabels()).toEqual(['First', 'Third']);
  });

  it('repaints the chips when the selection is driven from React state', async () => {
    await mountMulti({ initial: ['a'] });
    expect(chipLabels()).toEqual(['First']);
    q<HTMLButtonElement>('[data-testid="select-bc"]').click();
    await vi.waitFor(() => expect(chipLabels()).toEqual(['Second', 'Third']));
  });

  it('shows a chip for a selected value whose option arrives after mount', async () => {
    // The async-load case: the selection is restored (from a cookie, say) before the option list is
    // fetched. React marks the late option as selected and the dropdown's own observer re-reads it, so
    // the wrapper needs no extra work - this test is what guarantees that.
    function LateOptionsHost() {
      const [options, setOptions] = useState<SelectOption[]>([{ id: 'a', name: 'First' }]);
      const [values, setValues] = useState<string[]>(['b']);
      return (
        <div className="sbb-ui">
          <button type="button" data-testid="load" onClick={() => setOptions(OPTIONS)}>
            load
          </button>
          <SearchableSelect multiple value={values} onChange={setValues} options={options} />
        </div>
      );
    }
    render(<LateOptionsHost />);
    await vi.waitFor(() => expect(document.querySelector('.sd-trigger-multi')).not.toBeNull());
    expect(chipLabels()).toEqual([]);

    q<HTMLButtonElement>('[data-testid="load"]').click();
    await vi.waitFor(() => expect(chipLabels()).toEqual(['Second']));
  });

  it('renders disabled while the option list is loading', async () => {
    await mountMulti({ loading: true });
    expect(wrappedSelect().disabled).toBe(true);
    expect(container().classList.contains('disabled')).toBe(true);
  });

  it('rebuilds the control when the mode is flipped', async () => {
    // The dropdown takes `multiselect` at construction time, so the wrapper keys the instance on the
    // prop: without the rebuild the control would keep showing a single-select trigger.
    function ModeHost() {
      const [multiple, setMultiple] = useState(false);
      const [value, setValue] = useState('a');
      const [values, setValues] = useState<string[]>(['a', 'b']);
      return (
        <div className="sbb-ui">
          <button type="button" data-testid="flip" onClick={() => setMultiple(true)}>
            flip
          </button>
          {multiple ? (
            <SearchableSelect multiple value={values} onChange={setValues} options={OPTIONS} />
          ) : (
            <SearchableSelect value={value} onChange={setValue} options={OPTIONS} />
          )}
        </div>
      );
    }
    render(<ModeHost />);
    await vi.waitFor(() => expect(document.querySelector('.sd-trigger')).not.toBeNull());
    expect(trigger()).toHaveValue('First');
    expect(document.querySelector('.sd-trigger-multi')).toBeNull();

    q<HTMLButtonElement>('[data-testid="flip"]').click();
    await vi.waitFor(() => expect(document.querySelector('.sd-trigger-multi')).not.toBeNull());
    expect(chipLabels()).toEqual(['First', 'Second']);
    // Exactly one control: the previous instance was destroyed, not left behind.
    expect(document.querySelectorAll('.searchable-dropdown')).toHaveLength(1);
  });
});

describe('SearchableSelect option decorations', () => {
  const ICON = 'data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27/%3E';
  const DECORATED: SelectOption[] = [
    { id: 'a', name: 'Parent', iconURL: ICON, iconBg: '#1a3a5c' },
    { id: 'b', name: 'Child', iconURL: ICON, indent: true },
    { id: 'c', name: 'Plain' },
  ];

  it('carries the icon, its background and the indent class onto the popup options', async () => {
    await mount({ options: DECORATED });
    mousedown(trigger());
    const [parent, child, plain] = options();
    expect(parent.querySelector<HTMLImageElement>('img.option-icon')?.src).toContain('svg');
    expect(parent.querySelector<HTMLImageElement>('img.option-icon')?.style.backgroundColor).toBe('rgb(26, 58, 92)');
    expect(child.classList.contains('indented')).toBe(true);
    expect(parent.classList.contains('indented')).toBe(false);
    // An option without decorations renders no icon at all.
    expect(plain.querySelector('img.option-icon')).toBeNull();
  });

  it('shows the icon of the selected option on the multi-select chip', async () => {
    await mountMulti({ initial: ['a'], options: DECORATED });
    expect(q<HTMLImageElement>('.sd-chip img.sd-chip-icon').src).toContain('svg');
  });

  const SCOPED: SelectOption[] = [
    { id: 'a', name: 'Local' },
    { id: 'b', name: 'From global', inherited: true },
  ];

  // The name of an option: its label span where it has one (a row with an icon, a checkbox or a hint),
  // else its own text.
  const nameOf = (option: HTMLElement) => (option.querySelector('.option-label') ?? option).textContent;
  const hintOf = (option: HTMLElement) => option.querySelector<HTMLElement>('.option-hint');

  it('marks an inherited option with "global" as its hint instead of a name suffix', async () => {
    await mount({ options: SCOPED });
    mousedown(trigger());
    const [local, global] = options();
    // The name itself stays untouched - the marker is the hint, apart from the label.
    expect(options().map(nameOf)).toEqual(['Local', 'From global']);
    expect(global.classList.contains('parent')).toBe(true);
    expect(local.classList.contains('parent')).toBe(false);
    expect(hintOf(global)?.textContent).toBe('global');
    expect(hintOf(local)).toBeNull();

    const marker = getComputedStyle(hintOf(global)!);
    expect(marker.fontStyle).toBe('italic');
    expect(parseFloat(marker.fontSize)).toBeLessThan(parseFloat(getComputedStyle(global).fontSize));
    // Drawn once: the hint replaces the marker the shared CSS draws for the `parent` class.
    expect(getComputedStyle(global, '::after').content).toBe('none');
    expect(getComputedStyle(local, '::after').content).toBe('none');
  });

  it('shows "global" on an inherited option, not the hint it was given', async () => {
    await mount({ options: [SCOPED[0], { ...SCOPED[1], hint: 'Specification' }] });
    mousedown(trigger());
    expect(hintOf(options()[1])?.textContent).toBe('global');
  });

  it('keeps a long inherited name off the marker, which keeps its full width', async () => {
    await mount({ options: [SCOPED[0], { id: 'b', name: 'Global style package with long name', inherited: true }] });
    mousedown(trigger());
    const global = options()[1];
    const name = global.querySelector<HTMLElement>('.option-label')!;
    const marker = hintOf(global)!;
    // The popup is max-content, so the name is painted in full and the gap before the marker holds.
    expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
    const markerTextLeft = marker.getBoundingClientRect().left + parseFloat(getComputedStyle(marker).paddingLeft);
    expect(markerTextLeft - name.getBoundingClientRect().right).toBeGreaterThanOrEqual(16);
  });

  it('ellipsizes an inherited name at the cap and keeps it readable through the tooltip', async () => {
    const long = Array(4).fill('A global style package whose name does not fit').join(', ');
    await mount({ options: [SCOPED[0], { id: 'b', name: long, inherited: true }] });
    mousedown(trigger());
    const global = options()[1];
    const name = global.querySelector<HTMLElement>('.option-label')!;
    // Capped popup: the name ellipsizes before the marker instead of widening the popup, and the part
    // the ellipsis hides is still readable on the row.
    expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
    expect(getComputedStyle(name).textOverflow).toBe('ellipsis');
    expect(hintOf(global)!.getBoundingClientRect().right).toBeLessThanOrEqual(global.getBoundingClientRect().right);
    mouseover(global);
    expect(global.title).toBe(long);
  });

  it('writes an inherited option in normal weight and the ones of the scope in bold', async () => {
    await mount({ options: SCOPED });
    mousedown(trigger());
    const [local, global] = options();
    expect(getComputedStyle(global).fontWeight).toBe('400');
    expect(getComputedStyle(global).color).toBe('rgb(51, 51, 51)');
    expect(getComputedStyle(local).fontWeight).toBe('700');
  });

  // In both flex modes the option lays out its icon / checkbox and its label span, and the marker is the
  // hint after them: `margin-left: auto` pushes it to the right edge, `padding-left` keeps it off the label.
  const expectMarkerPlacement = (option: HTMLElement) => {
    const style = getComputedStyle(option);
    expect(style.display).toBe('flex');
    // Centered - baseline alignment would drop the name against its icon, whose baseline is its bottom edge.
    expect(style.alignItems).toBe('center');
    const marker = hintOf(option)!;
    expect(marker.textContent).toBe('global');
    expect(getComputedStyle(marker).paddingLeft).toBe('16px');
    expect(getComputedStyle(option, '::after').content).toBe('none');
    // The label is bounded, so a name longer than a consumer-capped popup ellipsizes rather than
    // pushing the marker out of the row.
    const label = getComputedStyle(option.querySelector('.option-label')!);
    expect(label.minWidth).toBe('0px');
    expect(label.textOverflow).toBe('ellipsis');
    expect(label.overflow).toBe('hidden');
  };

  it('keeps the flex layout and marker placement of an inherited option that also carries an icon', async () => {
    await mount({
      options: [
        { id: 'a', name: 'Local' },
        { ...SCOPED[1], iconURL: ICON },
      ],
    });
    mousedown(trigger());
    const global = options()[1];
    expect(global.classList.contains('has-icon')).toBe(true);
    expectMarkerPlacement(global);
  });

  it('keeps the flex layout and marker placement of an inherited option in multi-select mode', async () => {
    await mountMulti({ initial: [], options: SCOPED });
    mousedown(multiTrigger());
    const global = options()[1];
    expect(global.classList.contains('multiselect-option')).toBe(true);
    expectMarkerPlacement(global);
  });

  // Saving a global-scope configuration onto the project scope flips `inherited` on an option that
  // keeps its id and its label. That is an attribute change on an existing <option>, which the wrapped
  // dropdown does not watch - it would keep painting the stale "global" marker until the page reloads.
  function ScopeFlipHost() {
    const [inherited, setInherited] = useState(true);
    return (
      <div className="sbb-ui" style={{ width: 240, padding: 16 }}>
        <button type="button" data-testid="save-on-scope" onClick={() => setInherited(false)}>
          save
        </button>
        <SearchableSelect
          value="a"
          onChange={() => {}}
          options={[
            { id: 'a', name: 'Default', inherited },
            { id: 'b', name: 'Compact' },
          ]}
        />
      </div>
    );
  }

  it('drops the marker of an option that stops being inherited, with the popup open', async () => {
    render(<ScopeFlipHost />);
    await vi.waitFor(() => expect(document.querySelector('.searchable-dropdown .sd-trigger')).not.toBeNull());
    mousedown(trigger());
    expect(options()[0].classList.contains('parent')).toBe(true);

    q<HTMLButtonElement>('[data-testid="save-on-scope"]').click();
    await vi.waitFor(() => expect(options()[0].classList.contains('parent')).toBe(false));
    expect(labels()).toEqual(['Default', 'Compact']);
    expect(hintOf(options()[0])).toBeNull();
  });

  it('drops the marker of an option that stops being inherited, with the popup closed', async () => {
    render(<ScopeFlipHost />);
    await vi.waitFor(() => expect(document.querySelector('.searchable-dropdown .sd-trigger')).not.toBeNull());
    q<HTMLButtonElement>('[data-testid="save-on-scope"]').click();
    await flush();

    mousedown(trigger());
    expect(options()[0].classList.contains('parent')).toBe(false);
    expect(hintOf(options()[0])).toBeNull();
    // The trigger mirrors the class of the selected option, so it has to lose it as well.
    expect(trigger().classList.contains('parent')).toBe(false);
    expect(trigger()).toHaveValue('Default');
  });

  it('leaves the weights alone in a list with no inherited option', async () => {
    await mount({ options: OPTIONS });
    mousedown(trigger());
    // The control font weight (--sbb-control-font-weight), not the bold that only marks "this one is
    // of the current scope" in a list that mixes scopes.
    expect(getComputedStyle(options()[0]).fontWeight).toBe('600');
  });

  it('shows only the name on the trigger when an inherited option is selected', async () => {
    await mount({ initial: 'b', options: SCOPED });
    expect(trigger()).toHaveValue('From global');
  });

  const HINTED: SelectOption[] = [
    { id: 'spec', name: 'Requirements Specification', hint: 'Specification' },
    { id: 'design', name: 'Design' },
  ];
  it('shows a hint small and italic at the right of its option, apart from the name', async () => {
    // The plain option is the longest, so the hinted row has free room to push its hint across.
    await mount({ options: [HINTED[0], { id: 'long', name: 'A space whose title is much longer than the others' }] });
    mousedown(trigger());
    const [hinted, plain] = options();
    expect(hinted.classList.contains('has-hint')).toBe(true);
    expect(hinted.querySelector('.option-label')?.textContent).toBe('Requirements Specification');
    expect(hintOf(hinted)?.textContent).toBe('Specification');

    const style = getComputedStyle(hintOf(hinted)!);
    expect(style.fontStyle).toBe('italic');
    expect(style.fontWeight).toBe('400');
    expect(parseFloat(style.fontSize)).toBeLessThan(parseFloat(getComputedStyle(hinted).fontSize));
    // At the right edge of a flex row, a gap off the name, and never shrunk: the label ellipsizes before it.
    expect(getComputedStyle(hinted).display).toBe('flex');
    expect(style.paddingLeft).toBe('16px');
    expect(style.flexShrink).toBe('0');
    const rowContentRight = hinted.getBoundingClientRect().right - parseFloat(getComputedStyle(hinted).paddingRight);
    expect(Math.abs(hintOf(hinted)!.getBoundingClientRect().right - rowContentRight)).toBeLessThan(1);
    expect(parseFloat(style.marginLeft)).toBeGreaterThan(0);
    expect(getComputedStyle(hinted.querySelector('.option-label')!).textOverflow).toBe('ellipsis');

    // An option without a hint keeps its plain rendering.
    expect(plain.classList.contains('has-hint')).toBe(false);
    expect(hintOf(plain)).toBeNull();
  });

  it('shows only the name on the trigger when an option with a hint is selected', async () => {
    await mount({ initial: 'spec', options: HINTED });
    expect(trigger()).toHaveValue('Requirements Specification');
  });

  it('finds an option by its hint as well as by its name', async () => {
    await mount({ options: [...HINTED, { id: 'other', name: 'Other', hint: 'Archive' }] });
    mousedown(trigger());
    typeInto(searchBox(), 'archi');
    expect(options().map((o) => o.querySelector('.option-label')?.textContent ?? o.textContent)).toEqual(['Other']);
    typeInto(searchBox(), 'design');
    expect(options().map((o) => o.textContent)).toEqual(['Design']);
  });

  it('shows the hint in multi-select mode and next to an icon', async () => {
    await mountMulti({ options: [{ ...HINTED[0], iconURL: ICON }, HINTED[1]] });
    mousedown(multiTrigger());
    const hinted = options()[0];
    expect(hinted.classList.contains('multiselect-option')).toBe(true);
    expect(hinted.querySelector('img.option-icon')).not.toBeNull();
    expect(hintOf(hinted)?.textContent).toBe('Specification');
  });

  // A hint that changes on an option which keeps its id and name is an attribute change on an existing
  // <option>, which the wrapped dropdown does not watch - the key has to cover the hint.
  function HintFlipHost() {
    const [hint, setHint] = useState('Old');
    return (
      <div className="sbb-ui" style={{ width: 240, padding: 16 }}>
        <button type="button" data-testid="flip-hint" onClick={() => setHint('New')}>
          flip
        </button>
        <SearchableSelect value="a" onChange={() => {}} options={[{ id: 'a', name: 'Space', hint: hint }]} />
      </div>
    );
  }

  it('repaints a hint that changes on an option keeping its id and name', async () => {
    render(<HintFlipHost />);
    await vi.waitFor(() => expect(document.querySelector('.searchable-dropdown .sd-trigger')).not.toBeNull());
    mousedown(trigger());
    expect(hintOf(options()[0])?.textContent).toBe('Old');

    q<HTMLButtonElement>('[data-testid="flip-hint"]').click();
    await vi.waitFor(() => expect(hintOf(options()[0])?.textContent).toBe('New'));
  });
});

// The hosts above render the control bare. A consumer has to name it, here through `ariaLabel`.
describe('SearchableSelect accessibility', () => {
  it('has no WCAG A/AA violations as a single-select', async () => {
    render(
      <div className="sbb-ui">
        <SearchableSelect value="a" onChange={() => undefined} options={OPTIONS} ariaLabel="Colour" />
      </div>,
    );
    await vi.waitFor(() => expect(document.querySelector('.searchable-dropdown .sd-trigger')).not.toBeNull());
    expect(await a11yViolations()).toEqual([]);
  });

  it('has no WCAG A/AA violations as a multi-select', async () => {
    render(
      <div className="sbb-ui">
        <SearchableSelect
          multiple
          value={['a', 'b']}
          onChange={() => undefined}
          options={OPTIONS}
          ariaLabel="Colours"
        />
      </div>,
    );
    await vi.waitFor(() => expect(document.querySelector('.searchable-dropdown .sd-trigger-multi')).not.toBeNull());
    expect(await a11yViolations()).toEqual([]);
  });

  it('has no WCAG A/AA violations with the popup open on options with hints', async () => {
    render(
      <div className="sbb-ui">
        <SearchableSelect
          value="a"
          onChange={() => undefined}
          options={[
            { id: 'a', name: 'Requirements Specification', hint: 'Specification' },
            { id: 'b', name: 'Design', hint: 'design' },
          ]}
          ariaLabel="Space"
        />
      </div>,
    );
    await vi.waitFor(() => expect(document.querySelector('.searchable-dropdown .sd-trigger')).not.toBeNull());
    mousedown(trigger());
    await vi.waitFor(() => expect(options()).toHaveLength(2));
    expect(await a11yViolations()).toEqual([]);
  });

  it('has no WCAG A/AA violations with the multi-select popup open', async () => {
    render(
      <div className="sbb-ui">
        <SearchableSelect
          multiple
          value={['a', 'b']}
          onChange={() => undefined}
          options={OPTIONS}
          ariaLabel="Colours"
        />
      </div>,
    );
    await vi.waitFor(() => expect(document.querySelector('.searchable-dropdown .sd-trigger-multi')).not.toBeNull());
    mousedown(multiTrigger());
    await vi.waitFor(() => expect(options()).toHaveLength(3));
    expect(await a11yViolations()).toEqual([]);
  });
});
