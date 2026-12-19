import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SearchableDropdown from '../src/generic/SearchableDropdown.js';
import { mousedown, mouseover } from './helpers';

// Vanilla-class rendering & interaction behaviors (icons, chips, mouse, label resolution, change
// listener, clearable ×, refresh/sync) ported behavior-level from generic's suite. Where generic called
// the private `_renderOptions(items)` to populate the list, we open the popup for real (mousedown the
// trigger) instead. The portal-positioning tests (overflow-shift / dropup / reposition) are NOT ported:
// they mock a private `_position()` with hardcoded geometry - appearance is covered by visual regression.

let fixture: HTMLDivElement;

beforeEach(() => {
  fixture = document.createElement('div');
  fixture.innerHTML = `
    <div id="build-container"></div>
    <select id="single">
      <option value="a">A</option>
      <option value="b">B</option>
      <option value="c" disabled>C</option>
    </select>
    <select id="multi" multiple>
      <option value="a">A</option>
      <option value="b">B</option>
      <option value="c">C</option>
    </select>`;
  document.body.appendChild(fixture);
});

afterEach(() => {
  fixture.remove();
  document.querySelectorAll('.sd-portal').forEach((el) => el.remove());
});

const buildContainer = () => document.getElementById('build-container')!;
const single = () => document.getElementById('single') as HTMLSelectElement;
const multi = () => document.getElementById('multi') as HTMLSelectElement;
const itemByValue = (d: SearchableDropdown, value: string) => d.items.find((i: { value: string }) => i.value === value);
const iconSelect = (): HTMLSelectElement => {
  const select = document.createElement('select');
  select.innerHTML = '<option value="a" data-icon="/i/a.svg">A</option><option value="b">B</option>';
  fixture.appendChild(select);
  return select;
};

describe('option rendering: icons, classes, mouse', () => {
  it('overlays the selected option icon on a single-select trigger', () => {
    const dropdown = new SearchableDropdown({ element: iconSelect(), rememberSelection: false });
    expect(dropdown.triggerIcon.getAttribute('src')).toBe('/i/a.svg');
    expect(dropdown.trigger.classList.contains('has-icon')).toBe(true);
    dropdown.destroy();
  });

  it('renders an option-icon and has-icon class for single-select options', () => {
    const dropdown = new SearchableDropdown({ element: iconSelect(), rememberSelection: false });
    mousedown(dropdown.trigger);
    const first = dropdown.itemsEl.children[0] as HTMLElement;
    expect(first.classList.contains('has-icon')).toBe(true);
    expect(first.querySelector('img.option-icon')?.getAttribute('src')).toBe('/i/a.svg');
    dropdown.destroy();
  });

  it('renders icons and checkboxes inside multi-select options', () => {
    const dropdown = new SearchableDropdown({
      selectContainer: buildContainer(),
      multiselect: true,
      rememberSelection: false,
    });
    dropdown.addOption('a', 'A', '/i/a.svg');
    mousedown(dropdown.trigger);
    const opt = dropdown.itemsEl.children[0] as HTMLElement;
    expect(opt.classList.contains('multiselect-option')).toBe(true);
    expect(opt.querySelector('.sd-checkbox')).not.toBeNull();
    expect(opt.querySelector('img.option-icon')?.getAttribute('src')).toBe('/i/a.svg');
    dropdown.destroy();
  });

  it('applies an icon background tile from data-icon-bg (element mode)', () => {
    const select = document.createElement('select');
    select.innerHTML =
      '<option value="a" data-icon="/i/a.svg" data-icon-bg="#1a3a5c">A</option><option value="b" data-icon="/i/b.svg">B</option>';
    fixture.appendChild(select);
    const dropdown = new SearchableDropdown({ element: select, rememberSelection: false });
    expect(dropdown.triggerIcon.classList.contains('has-icon-bg')).toBe(true);
    expect(dropdown.triggerIcon.style.backgroundColor).not.toBe('');
    mousedown(dropdown.trigger);
    const iconA = dropdown.itemsEl.children[0].querySelector('img.option-icon') as HTMLElement;
    const iconB = dropdown.itemsEl.children[1].querySelector('img.option-icon') as HTMLElement;
    expect(iconA.classList.contains('has-icon-bg')).toBe(true);
    expect(iconB.classList.contains('has-icon-bg')).toBe(false);
    dropdown.destroy();
  });

  it('accepts an icon background as the 4th addOption argument (build mode)', () => {
    const dropdown = new SearchableDropdown({ selectContainer: buildContainer(), rememberSelection: false });
    dropdown.addOption('a', 'A', '/i/a.svg', '#1a3a5c');
    dropdown.addOption('b', 'B', '/i/b.svg');
    mousedown(dropdown.trigger);
    const iconA = dropdown.itemsEl.children[0].querySelector('img.option-icon') as HTMLElement;
    const iconB = dropdown.itemsEl.children[1].querySelector('img.option-icon') as HTMLElement;
    expect(iconA.classList.contains('has-icon-bg')).toBe(true);
    expect(iconB.classList.contains('has-icon-bg')).toBe(false);
    dropdown.destroy();
  });

  it('mirrors an option CSS class onto the rendered option when preserveOptionClasses', () => {
    const select = document.createElement('select');
    select.innerHTML = '<option value="a" class="parent">A</option>';
    fixture.appendChild(select);
    const dropdown = new SearchableDropdown({ element: select, preserveOptionClasses: true, rememberSelection: false });
    mousedown(dropdown.trigger);
    expect((dropdown.itemsEl.children[0] as HTMLElement).classList.contains('parent')).toBe(true);
    dropdown.destroy();
  });

  it('caps the popup width and carries the full label as the row tooltip', () => {
    const long = Array(4).fill('A configuration name far too long to fit the popup').join(', ');
    const select = document.createElement('select');
    select.innerHTML = `<option value="a">${long}</option>`;
    fixture.appendChild(select);
    const dropdown = new SearchableDropdown({ element: select, rememberSelection: false });
    mousedown(dropdown.trigger);
    const option = dropdown.itemsEl.children[0] as HTMLElement;
    // Capped, so the row ellipsizes instead of growing the popup past the window - and the name the
    // ellipsis hides stays readable through the tooltip. The cap is a content-box max-width, so the
    // painted popup is the token plus its 1px borders.
    expect(getComputedStyle(dropdown.optionsEl).maxWidth).toBe('480px');
    expect(dropdown.optionsEl.offsetWidth).toBeLessThanOrEqual(482);
    mouseover(option);
    expect(option.title).toBe(long);
    dropdown.destroy();
  });

  it('tooltips a row cut by less than its own right padding', () => {
    const long = 'A configuration name inherited from the global scope';
    const select = document.createElement('select');
    select.innerHTML = `<option value="a" class="parent">${long}</option>`;
    fixture.appendChild(select);
    const dropdown = new SearchableDropdown({ element: select, preserveOptionClasses: true, rememberSelection: false });
    mousedown(dropdown.trigger);
    const option = dropdown.itemsEl.children[0] as HTMLElement;
    const range = document.createRange();
    range.selectNodeContents(option);
    const textWidth = range.getBoundingClientRect().width;
    const style = getComputedStyle(option);
    const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    // Cap the popup so the name is cut by 10px - inside the 56px this row reserves for the marker,
    // which is the window where the row ellipsizes and the tooltip has to follow.
    dropdown.portal.style.setProperty('--sbb-option-max-width', `${Math.round(textWidth + padding - 10)}px`);
    expect(option.clientWidth - padding).toBeLessThan(textWidth);
    mouseover(option);
    expect(option.title).toBe(long);
    dropdown.destroy();
  });

  it('leaves a row that fits without a tooltip', () => {
    const dropdown = new SearchableDropdown({ element: single(), rememberSelection: false });
    mousedown(dropdown.trigger);
    const option = dropdown.itemsEl.children[0] as HTMLElement;
    // A title here would be an accessible description repeating the name the row already carries.
    mouseover(option);
    expect(option.title).toBe('');
    dropdown.destroy();
  });

  it('ellipsizes the label of an icon row at the cap', () => {
    const long = Array(4).fill('An option label that does not fit next to its icon').join(', ');
    const select = document.createElement('select');
    select.innerHTML = `<option value="a" data-icon="/i/a.svg">${long}</option>`;
    fixture.appendChild(select);
    const dropdown = new SearchableDropdown({ element: select, rememberSelection: false });
    mousedown(dropdown.trigger);
    const label = dropdown.itemsEl.children[0].querySelector('.option-label') as HTMLElement;
    // The label is a flex item, so it needs bounding of its own: unbounded it keeps its full width and
    // the option's overflow cuts it mid-glyph, with no ellipsis.
    expect(label.scrollWidth).toBeGreaterThan(label.clientWidth);
    expect(label.getBoundingClientRect().right).toBeLessThanOrEqual(dropdown.optionsEl.getBoundingClientRect().right);
    expect(getComputedStyle(label).textOverflow).toBe('ellipsis');
    dropdown.destroy();
  });

  it('highlights on mouseover and selects on option mousedown', () => {
    const dropdown = new SearchableDropdown({ element: single(), rememberSelection: false });
    mousedown(dropdown.trigger);
    const bOption = dropdown.itemsEl.children[1] as HTMLElement;
    bOption.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(bOption.classList.contains('active')).toBe(true);
    mousedown(bOption);
    expect(dropdown.getSelectedValue()).toBe('b');
    dropdown.destroy();
  });
});

describe('label text resolution', () => {
  it('prefers the passed label element text for aria-label', () => {
    const label = document.createElement('label');
    label.textContent = '  Colour  ';
    const dropdown = new SearchableDropdown({ selectContainer: buildContainer(), label, rememberSelection: false });
    expect(dropdown.trigger.getAttribute('aria-label')).toBe('Colour');
    dropdown.destroy();
  });

  it('falls back to the <select> aria-label attribute', () => {
    const select = single();
    select.setAttribute('aria-label', 'Sizes');
    const dropdown = new SearchableDropdown({ element: select, rememberSelection: false });
    expect(dropdown.trigger.getAttribute('aria-label')).toBe('Sizes');
    dropdown.destroy();
  });

  it('falls back to the text of a <label for> pointing at the <select>', () => {
    const label = document.createElement('label');
    label.htmlFor = 'single';
    label.textContent = 'Size:';
    fixture.appendChild(label);
    const dropdown = new SearchableDropdown({ element: single(), rememberSelection: false });
    expect(dropdown.trigger).toHaveAccessibleName('Size:');
    dropdown.destroy();
  });

  // react-sbb-polarion patch: generic finds only a <label for>, so a wrapping label left the trigger unnamed.
  it('falls back to the text of a <label> wrapped around the <select>, without the option texts', () => {
    const label = document.createElement('label');
    label.innerHTML =
      '<span>Direction:</span><select><option value="d">Direct</option><option value="r">Reverse</option></select>';
    fixture.appendChild(label);
    const dropdown = new SearchableDropdown({ element: label.querySelector('select')!, rememberSelection: false });
    expect(dropdown.trigger).toHaveAccessibleName('Direction:');
    dropdown.destroy();
  });

  it('sets no aria-label for a <select> with no label of any kind', () => {
    const select = document.createElement('select');
    select.innerHTML = '<option value="a">A</option>';
    fixture.appendChild(select);
    const dropdown = new SearchableDropdown({ element: select, rememberSelection: false });
    expect(dropdown.trigger.hasAttribute('aria-label')).toBe(false);
    dropdown.destroy();
  });
});

describe('focus + change listener', () => {
  it('focuses the trigger (not a search box) when opened without search', () => {
    const dropdown = new SearchableDropdown({ element: single(), searchable: false, rememberSelection: false });
    mousedown(dropdown.trigger);
    expect(document.activeElement).toBe(dropdown.trigger);
    dropdown.destroy();
  });

  it('fires the change listener with the instance on selection', () => {
    const listener = vi.fn();
    const dropdown = new SearchableDropdown({ element: single(), changeListener: listener, rememberSelection: false });
    dropdown.selectItem(itemByValue(dropdown, 'b'));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(dropdown);
    dropdown.destroy();
  });
});

describe('multi-select chips', () => {
  it('renders one chip per selected value and removes on chip × mousedown', () => {
    const select = multi();
    const dropdown = new SearchableDropdown({ element: select, multiselect: true, rememberSelection: false });
    dropdown.selectItem(itemByValue(dropdown, 'a'));
    dropdown.selectItem(itemByValue(dropdown, 'b'));
    expect(dropdown.trigger.querySelectorAll('.sd-chip')).toHaveLength(2);
    mousedown(dropdown.trigger.querySelector('.sd-chip .sd-chip-remove')!);
    expect(dropdown.getSelectedValue()).toEqual(['b']);
    expect(select.querySelector<HTMLOptionElement>("option[value='a']")!.selected).toBe(false);
    dropdown.destroy();
  });

  it('Backspace leaves a selected disabled option as it is', () => {
    const select = document.createElement('select');
    select.multiple = true;
    select.innerHTML = '<option value="a" selected>A</option><option value="b" selected disabled>B</option>';
    fixture.appendChild(select);
    const dropdown = new SearchableDropdown({ element: select, multiselect: true, rememberSelection: false });
    const event = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true });
    dropdown.trigger.dispatchEvent(event);
    // The last chip is a disabled option, which its × does not remove either.
    expect(event.defaultPrevented).toBe(false);
    expect(dropdown.getSelectedValue()).toEqual(['a', 'b']);
    dropdown.destroy();
  });

  it('Backspace on the trigger of an open popup without a search box removes the last chip', () => {
    const select = multi();
    const dropdown = new SearchableDropdown({
      element: select,
      multiselect: true,
      searchable: false,
      rememberSelection: false,
    });
    dropdown.selectItem(itemByValue(dropdown, 'a'));
    dropdown.selectItem(itemByValue(dropdown, 'b'));
    mousedown(dropdown.trigger);
    const event = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true });
    dropdown.trigger.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(dropdown.getSelectedValue()).toEqual(['a']);
    const rows = Array.from(document.querySelectorAll('.sd-portal .items .option'));
    expect(rows.map((o) => o.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    dropdown.destroy();
  });

  it('shows the placeholder when nothing is selected', () => {
    const dropdown = new SearchableDropdown({
      selectContainer: buildContainer(),
      multiselect: true,
      placeholder: 'Pick some',
      rememberSelection: false,
    });
    dropdown.addOption('a', 'A');
    const ph = dropdown.trigger.querySelector('.sd-placeholder');
    expect(ph?.textContent).toBe('Pick some');
    dropdown.destroy();
  });

  it('getSelectedText returns an array of labels in multi-select', () => {
    const dropdown = new SearchableDropdown({ element: multi(), multiselect: true, rememberSelection: false });
    dropdown.selectItem(itemByValue(dropdown, 'a'));
    dropdown.selectItem(itemByValue(dropdown, 'c'));
    expect(dropdown.getSelectedText()).toEqual(['A', 'C']);
    dropdown.destroy();
  });

  it('renders the option icon (and its tile) inside a selected chip', () => {
    const dropdown = new SearchableDropdown({
      selectContainer: buildContainer(),
      multiselect: true,
      rememberSelection: false,
    });
    dropdown.addOption('a', 'A', '/i/a.svg', '#1a3a5c');
    dropdown.selectValue('a');
    const icon = dropdown.trigger.querySelector('.sd-chip img.sd-chip-icon') as HTMLElement;
    expect(icon.getAttribute('src')).toBe('/i/a.svg');
    expect(icon.classList.contains('has-icon-bg')).toBe(true);
    dropdown.destroy();
  });

  it('renders no chip icon when the option has no icon', () => {
    const dropdown = new SearchableDropdown({
      selectContainer: buildContainer(),
      multiselect: true,
      rememberSelection: false,
    });
    dropdown.addOption('a', 'A');
    dropdown.selectValue('a');
    const chip = dropdown.trigger.querySelector('.sd-chip')!;
    expect(chip.querySelector('img.sd-chip-icon')).toBeNull();
    expect(chip.querySelector('.sd-chip-label')?.textContent).toBe('A');
    dropdown.destroy();
  });
});

describe('clearable × button', () => {
  it('clears the selection when the × button is pressed', () => {
    const select = document.createElement('select');
    select.innerHTML = '<option value="a">A</option><option value="b" selected>B</option>';
    fixture.appendChild(select);
    const dropdown = new SearchableDropdown({
      element: select,
      clearable: true,
      allowEmpty: true,
      rememberSelection: false,
    });
    expect(dropdown.container.classList.contains('has-value')).toBe(true);
    mousedown(dropdown.clearButton);
    expect(select.selectedIndex).toBe(-1);
    expect(dropdown.container.classList.contains('has-value')).toBe(false);
    dropdown.destroy();
  });
});

describe('refresh + syncFromElement', () => {
  it('refresh keeps build-mode items', () => {
    const dropdown = new SearchableDropdown({ selectContainer: buildContainer(), rememberSelection: false });
    dropdown.addOption('a', 'A');
    dropdown.addOption('b', 'B');
    dropdown.refresh();
    expect(dropdown.items).toHaveLength(2);
    dropdown.destroy();
  });

  it('syncFromElement is a no-op in build mode', () => {
    const dropdown = new SearchableDropdown({ selectContainer: buildContainer(), rememberSelection: false });
    dropdown.addOption('a', 'A');
    expect(() => dropdown.syncFromElement()).not.toThrow();
    expect(dropdown.getSelectedValue()).toBe('a');
    dropdown.destroy();
  });

  it('keeps the first option when the <select> is left blank (no allowEmpty)', () => {
    const select = single();
    const dropdown = new SearchableDropdown({ element: select, rememberSelection: false });
    select.selectedIndex = -1;
    select.dispatchEvent(new Event('change'));
    expect(select.selectedIndex).toBe(0);
    expect(dropdown.trigger.value).toBe('A');
    dropdown.destroy();
  });

  it('syncFromElement re-syncs multi-select from the native <select multiple>', () => {
    const select = multi();
    const dropdown = new SearchableDropdown({ element: select, multiselect: true, rememberSelection: false });
    select.querySelector<HTMLOptionElement>("option[value='b']")!.selected = true;
    dropdown.syncFromElement();
    expect(dropdown.getSelectedValue()).toEqual(['b']);
    dropdown.destroy();
  });
});
