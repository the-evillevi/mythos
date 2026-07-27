import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './dialog';
import { DatePicker } from './date-picker';

function renderInDialog(onChange: (value: string) => void) {
  render(
    <Dialog>
      <DialogTrigger>Abrir</DialogTrigger>
      <DialogContent>
        <DialogTitle>Renovar</DialogTitle>
        <DatePicker id="date" onChange={onChange} value="2026-07-20" />
      </DialogContent>
    </Dialog>,
  );
}

async function openCalendar() {
  fireEvent.click(screen.getByText('Abrir'));
  fireEvent.click(await screen.findByRole('button', { name: /julio/ }));

  return screen.findByRole('grid');
}

describe('DatePicker', () => {
  it('reports a different day picked inside a modal dialog', async () => {
    const onChange = vi.fn();
    renderInDialog(onChange);

    const calendar = await openCalendar();
    fireEvent.click(within(calendar).getByText('18'));

    expect(onChange).toHaveBeenCalledWith('2026-07-18');
  });

  // Without `required` react-day-picker treats this as a deselect and emits
  // undefined, so the picker closed without reporting the date the user clicked.
  it('reports the already selected day when it is picked again', async () => {
    const onChange = vi.fn();
    renderInDialog(onChange);

    const calendar = await openCalendar();
    fireEvent.click(within(calendar).getByText('20'));

    expect(onChange).toHaveBeenCalledWith('2026-07-20');
  });

  it('opens outside a dialog too', async () => {
    render(<DatePicker id="date" onChange={vi.fn()} value="2026-07-20" />);

    fireEvent.click(screen.getByRole('button', { name: /julio/ }));

    expect(await screen.findByRole('grid')).toBeInTheDocument();
  });
});
