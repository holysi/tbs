import { createButton, createElement } from './element-helpers.ts';
import { percentToShare, roundDecimal, shareToPercent } from './percentage.ts';

let fieldIdentityCounter = 0;

function nextFieldElementId(fieldPath: string): string {
  fieldIdentityCounter += 1;
  const safePath = fieldPath.replace(/[^a-zA-Z0-9_-]/g, '-');
  return `editor-field-${safePath}-${fieldIdentityCounter}`;
}

export type FieldShellOptions = {
  fieldPath: string;
  label: string;
  unit?: string;
  rangeText?: string;
  description: string;
  isModified: boolean;
  onRevert?: () => void;
};

export function createFieldShell(
  options: FieldShellOptions,
  control: HTMLElement,
  inputId?: string,
): HTMLElement {
  const wrapper = createElement(
    'div',
    options.isModified ? 'field-row is-modified' : 'field-row',
  );
  wrapper.setAttribute('data-field-path', options.fieldPath);

  const header = createElement('div', 'field-header');
  const labelGroup = createElement('div', 'field-label-group');
  const labelElement = createElement('label', 'field-label', options.label);
  if (inputId !== undefined) {
    labelElement.htmlFor = inputId;
  }
  labelGroup.append(labelElement);

  if (options.unit !== undefined && options.unit.length > 0) {
    labelGroup.append(createElement('span', 'field-unit', `單位：${options.unit}`));
  }
  if (options.rangeText !== undefined && options.rangeText.length > 0) {
    labelGroup.append(createElement('span', 'field-range', `範圍：${options.rangeText}`));
  }
  header.append(labelGroup);

  const statusGroup = createElement('div', 'field-status-group');
  if (options.isModified) {
    statusGroup.append(createElement('span', 'modified-badge', '已修改'));
    if (options.onRevert !== undefined) {
      statusGroup.append(
        createButton({
          className: 'secondary-button compact-button revert-field-button',
          text: '還原',
          ariaLabel: `還原${options.label}`,
          onClick: options.onRevert,
        }),
      );
    }
  }
  header.append(statusGroup);

  wrapper.append(header, control, createElement('p', 'field-description', options.description));
  return wrapper;
}

export function renderReadOnlyField(options: {
  fieldPath: string;
  label: string;
  value: string;
  description: string;
}): HTMLElement {
  const inputId = nextFieldElementId(options.fieldPath);
  const input = document.createElement('input');
  input.id = inputId;
  input.type = 'text';
  input.className = 'editor-input is-readonly';
  input.value = options.value;
  input.readOnly = true;
  input.setAttribute('data-field-input', options.fieldPath);

  return createFieldShell(
    {
      fieldPath: options.fieldPath,
      label: options.label,
      description: options.description,
      isModified: false,
    },
    input,
    inputId,
  );
}

export function renderTextField(options: {
  fieldPath: string;
  label: string;
  value: string;
  description: string;
  isModified: boolean;
  multiline?: boolean;
  onChange: (nextValue: string) => void;
  onRevert?: () => void;
}): HTMLElement {
  const inputId = nextFieldElementId(options.fieldPath);
  let control: HTMLInputElement | HTMLTextAreaElement;
  if (options.multiline === true) {
    const area = document.createElement('textarea');
    area.className = 'editor-textarea';
    area.value = options.value;
    area.addEventListener('change', () => options.onChange(area.value));
    control = area;
  } else {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'editor-input';
    input.value = options.value;
    input.addEventListener('change', () => options.onChange(input.value));
    control = input;
  }
  control.id = inputId;
  control.setAttribute('data-field-input', options.fieldPath);

  return createFieldShell(
    {
      fieldPath: options.fieldPath,
      label: options.label,
      description: options.description,
      isModified: options.isModified,
      ...(options.onRevert !== undefined ? { onRevert: options.onRevert } : {}),
    },
    control,
    inputId,
  );
}

export function renderNumberField(options: {
  fieldPath: string;
  label: string;
  value: number;
  unit?: string;
  rangeText?: string;
  description: string;
  minimum?: number;
  maximum?: number;
  step?: number;
  isInteger?: boolean;
  isPercent?: boolean;
  isModified: boolean;
  onChange: (nextValue: number) => void;
  onRevert?: () => void;
}): HTMLElement {
  const inputId = nextFieldElementId(options.fieldPath);
  const container = createElement('div', 'number-control-row');
  const input = document.createElement('input');
  input.id = inputId;
  input.type = 'number';
  input.className = 'editor-input number-input';
  if (options.minimum !== undefined) input.min = String(options.minimum);
  if (options.maximum !== undefined) input.max = String(options.maximum);
  if (options.step !== undefined) input.step = String(options.step);

  const displayedValue =
    options.isPercent === true ? shareToPercent(options.value) : roundDecimal(options.value, 4);
  input.value = Number.isFinite(displayedValue) ? String(displayedValue) : '';
  input.setAttribute('data-field-input', options.fieldPath);

  input.addEventListener('change', () => {
    const parsed = Number(input.value);
    if (!Number.isFinite(parsed)) return;
    if (options.isPercent === true) {
      options.onChange(percentToShare(parsed));
      return;
    }
    if (options.isInteger === true) {
      options.onChange(Math.round(parsed));
      return;
    }
    options.onChange(roundDecimal(parsed, 4));
  });

  container.append(input);
  if (options.unit !== undefined && options.unit.length > 0) {
    container.append(createElement('span', 'control-unit-suffix', options.unit));
  }

  return createFieldShell(
    {
      fieldPath: options.fieldPath,
      label: options.label,
      description: options.description,
      isModified: options.isModified,
      ...(options.unit !== undefined ? { unit: options.unit } : {}),
      ...(options.rangeText !== undefined ? { rangeText: options.rangeText } : {}),
      ...(options.onRevert !== undefined ? { onRevert: options.onRevert } : {}),
    },
    container,
    inputId,
  );
}

export function renderSliderField(options: {
  fieldPath: string;
  label: string;
  value: number;
  minimum: number;
  maximum: number;
  unit?: string;
  rangeText?: string;
  description: string;
  isModified: boolean;
  onChange: (nextValue: number) => void;
  onRevert?: () => void;
}): HTMLElement {
  const inputId = nextFieldElementId(options.fieldPath);
  const row = createElement('div', 'slider-control-row');

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = 'editor-slider';
  slider.min = String(options.minimum);
  slider.max = String(options.maximum);
  slider.step = '1';
  slider.value = String(options.value);
  slider.setAttribute('aria-label', `${options.label}滑桿`);

  const numberInput = document.createElement('input');
  numberInput.id = inputId;
  numberInput.type = 'number';
  numberInput.className = 'editor-input compact-number-input';
  numberInput.min = String(options.minimum);
  numberInput.max = String(options.maximum);
  numberInput.step = '1';
  numberInput.value = String(options.value);
  numberInput.setAttribute('data-field-input', options.fieldPath);

  slider.addEventListener('change', () => {
    const parsed = Math.round(Number(slider.value));
    if (Number.isFinite(parsed)) options.onChange(parsed);
  });

  numberInput.addEventListener('change', () => {
    const parsed = Math.round(Number(numberInput.value));
    if (Number.isFinite(parsed)) options.onChange(parsed);
  });

  row.append(slider, numberInput);
  if (options.unit !== undefined && options.unit.length > 0) {
    row.append(createElement('span', 'control-unit-suffix', options.unit));
  }

  return createFieldShell(
    {
      fieldPath: options.fieldPath,
      label: options.label,
      description: options.description,
      isModified: options.isModified,
      ...(options.unit !== undefined ? { unit: options.unit } : {}),
      ...(options.rangeText !== undefined ? { rangeText: options.rangeText } : {}),
      ...(options.onRevert !== undefined ? { onRevert: options.onRevert } : {}),
    },
    row,
    inputId,
  );
}

export type SelectOptionItem = {
  value: string;
  label: string;
};

export function renderSelectField(options: {
  fieldPath: string;
  label: string;
  value: string;
  choices: SelectOptionItem[];
  description: string;
  isModified: boolean;
  onChange: (nextValue: string) => void;
  onRevert?: () => void;
}): HTMLElement {
  const inputId = nextFieldElementId(options.fieldPath);
  const select = document.createElement('select');
  select.id = inputId;
  select.className = 'editor-select';
  select.setAttribute('data-field-input', options.fieldPath);

  let hasCurrent = false;
  for (const choice of options.choices) {
    const optionElement = document.createElement('option');
    optionElement.value = choice.value;
    optionElement.textContent = choice.label;
    if (choice.value === options.value) hasCurrent = true;
    select.append(optionElement);
  }
  if (!hasCurrent && options.value.length > 0) {
    const missingOption = document.createElement('option');
    missingOption.value = options.value;
    missingOption.textContent = `未找到項目（${options.value}）`;
    select.append(missingOption);
  }
  select.value = options.value;

  select.addEventListener('change', () => options.onChange(select.value));

  return createFieldShell(
    {
      fieldPath: options.fieldPath,
      label: options.label,
      description: options.description,
      isModified: options.isModified,
      ...(options.onRevert !== undefined ? { onRevert: options.onRevert } : {}),
    },
    select,
    inputId,
  );
}

export function renderCheckboxField(options: {
  fieldPath: string;
  label: string;
  checkboxText: string;
  checked: boolean;
  description: string;
  isModified: boolean;
  onChange: (nextChecked: boolean) => void;
  onRevert?: () => void;
}): HTMLElement {
  const inputId = nextFieldElementId(options.fieldPath);
  const row = createElement('label', 'checkbox-control-row');
  row.htmlFor = inputId;

  const checkbox = document.createElement('input');
  checkbox.id = inputId;
  checkbox.type = 'checkbox';
  checkbox.className = 'editor-checkbox';
  checkbox.checked = options.checked;
  checkbox.setAttribute('data-field-input', options.fieldPath);
  checkbox.addEventListener('change', () => options.onChange(checkbox.checked));

  row.append(checkbox, createElement('span', 'checkbox-text', options.checkboxText));

  return createFieldShell(
    {
      fieldPath: options.fieldPath,
      label: options.label,
      description: options.description,
      isModified: options.isModified,
      ...(options.onRevert !== undefined ? { onRevert: options.onRevert } : {}),
    },
    row,
    inputId,
  );
}

export function renderNullableNumberField(options: {
  fieldPath: string;
  label: string;
  value: number | null;
  defaultValue: number;
  unit: string;
  rangeText: string;
  description: string;
  isModified: boolean;
  onChange: (nextValue: number | null) => void;
  onRevert?: () => void;
}): HTMLElement {
  const inputId = nextFieldElementId(options.fieldPath);
  const row = createElement('div', 'nullable-number-row');

  const toggleLabel = createElement('label', 'checkbox-control-row');
  const toggle = document.createElement('input');
  toggle.type = 'checkbox';
  toggle.className = 'editor-checkbox';
  toggle.checked = options.value === null;
  toggle.setAttribute('data-not-for-sale', options.fieldPath);
  toggle.addEventListener('change', () => {
    options.onChange(toggle.checked ? null : options.defaultValue);
  });
  toggleLabel.append(toggle, createElement('span', 'checkbox-text', '不販售'));

  const numberInput = document.createElement('input');
  numberInput.id = inputId;
  numberInput.type = 'number';
  numberInput.className = 'editor-input number-input';
  numberInput.min = '1';
  numberInput.step = '1';
  numberInput.disabled = options.value === null;
  numberInput.value = options.value === null ? '' : String(options.value);
  numberInput.placeholder = '不販售';
  numberInput.setAttribute('data-field-input', options.fieldPath);
  numberInput.addEventListener('change', () => {
    const parsed = Math.round(Number(numberInput.value));
    if (Number.isFinite(parsed) && parsed > 0) {
      options.onChange(parsed);
    }
  });

  row.append(toggleLabel, numberInput, createElement('span', 'control-unit-suffix', options.unit));

  return createFieldShell(
    {
      fieldPath: options.fieldPath,
      label: options.label,
      unit: options.unit,
      rangeText: options.rangeText,
      description: options.description,
      isModified: options.isModified,
      ...(options.onRevert !== undefined ? { onRevert: options.onRevert } : {}),
    },
    row,
    inputId,
  );
}

export function renderColorField(options: {
  fieldPath: string;
  label: string;
  value: string;
  description: string;
  isModified: boolean;
  onChange: (nextValue: string) => void;
  onRevert?: () => void;
}): HTMLElement {
  const inputId = nextFieldElementId(options.fieldPath);
  const row = createElement('div', 'color-control-row');

  const swatch = document.createElement('input');
  swatch.type = 'color';
  swatch.className = 'editor-color-picker';
  swatch.value = /^#[0-9a-fA-F]{6}$/.test(options.value) ? options.value : '#6b6b6b';
  swatch.setAttribute('aria-label', `${options.label}色盤`);
  swatch.addEventListener('change', () => options.onChange(swatch.value));

  const textInput = document.createElement('input');
  textInput.id = inputId;
  textInput.type = 'text';
  textInput.className = 'editor-input color-code-input';
  textInput.value = options.value;
  textInput.setAttribute('data-field-input', options.fieldPath);
  textInput.addEventListener('change', () => options.onChange(textInput.value.trim()));

  row.append(swatch, textInput);

  return createFieldShell(
    {
      fieldPath: options.fieldPath,
      label: options.label,
      rangeText: '十六進位色碼（例如 #b8860b）',
      description: options.description,
      isModified: options.isModified,
      ...(options.onRevert !== undefined ? { onRevert: options.onRevert } : {}),
    },
    row,
    inputId,
  );
}
