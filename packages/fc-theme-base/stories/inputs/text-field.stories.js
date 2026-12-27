import { expect } from 'storybook/test';
import { snippet } from '../liquid.js';

/** `snippets/ui-text-field.liquid`: a labeled single-line or multiline text input. */
export default {
  title: 'Inputs/Text field',
  render: snippet('ui-text-field'),
  args: { id: 'ContactName', name: 'contact[name]', label: 'Name', autocomplete: 'name' },
};

export const Default = {
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByRole('textbox', { name: 'Name' });
    await userEvent.type(input, 'Sam Rivera');
    await expect(input).toHaveValue('Sam Rivera');
  },
};

export const Email = {
  args: { id: 'ContactEmail', name: 'contact[email]', label: 'Email', type: 'email', autocomplete: 'email', required: true },
  play: async ({ canvas }) => {
    const input = canvas.getByRole('textbox', { name: 'Email' });
    await expect(input).toHaveAttribute('type', 'email');
    await expect(input).toBeRequired();
  },
};

export const Multiline = {
  args: { id: 'ContactMessage', name: 'contact[body]', label: 'Message', multiline: true, rows: 5 },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('textbox', { name: 'Message' }).tagName).toBe('TEXTAREA');
  },
};

export const WithPrefix = {
  args: { id: 'PriceMin', name: 'filter.v.price.gte', label: 'From', prefix: '$', inputmode: 'decimal' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('textbox', { name: 'From ($)' })).toHaveAttribute('inputmode', 'decimal');
  },
};

/** A wrong field shows its error under it, which it reads after its label. */
export const Invalid = {
  args: { invalid: true, error: 'Enter your name' },
  play: async ({ canvas }) => {
    const input = canvas.getByRole('textbox', { name: 'Name' });
    await expect(input).toBeInvalid();
    await expect(input).toHaveAccessibleDescription('Enter your name');
    await expect(canvas.getByText('Enter your name')).toBeVisible();
  },
};

/** An error given to a valid field waits, hidden, for a script to show it. */
export const ErrorWaiting = {
  args: { error: 'Enter your name' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('textbox', { name: 'Name' })).not.toHaveAttribute('aria-describedby');
    await expect(canvas.getByText('Enter your name')).not.toBeVisible();
  },
};

/**
 * A date field with a calendar icon. A date can't show a placeholder, so its own is drawn over it while a script marks
 * it empty, until it takes focus.
 */
export const DateField = {
  args: { id: 'SendOn', name: 'send_on', label: 'Send on', type: 'date', icon: 'calendar', placeholder: 'Pick a date', min: '2026-12-13', max: '2027-03-12' },
  play: async ({ canvas }) => {
    const input = canvas.getByLabelText('Send on');
    await expect(input).toHaveAttribute('min', '2026-12-13');
    await expect(input).not.toHaveAttribute('placeholder');
    await expect(canvas.getByText('Pick a date')).not.toBeVisible();
    input.toggleAttribute('data-empty', true);
    await expect(canvas.getByText('Pick a date')).toBeVisible();
    input.focus();
    await expect(canvas.getByText('Pick a date')).not.toBeVisible();
  },
};

export const Disabled = {
  args: { disabled: true, value: 'Sam Rivera' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('textbox', { name: 'Name' })).toBeDisabled();
  },
};
