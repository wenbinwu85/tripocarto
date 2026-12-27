import {TestBed} from '@angular/core/testing';
import {beforeEach, describe, expect, it} from 'vitest';
import {NotesFormModalComponent} from './notes-form-modal.component';

describe('NotesFormModalComponent', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [NotesFormModalComponent],
    }).compileComponents();
  });

  it('reactively updates parsed markdown preview and sanitizes XSS', () => {
    const fixture = TestBed.createComponent(NotesFormModalComponent);
    fixture.componentRef.setInput('tripId', '1');
    fixture.detectChanges();

    const component = fixture.componentInstance;
    component.notesForm.controls.notes.setValue(
      '# Tokyo\n\n<script>alert("xss")</script>\n\n**Shibuya**',
    );
    fixture.detectChanges();

    const html = component.parsedNotes();
    expect(html).toContain('<h1>Tokyo</h1>');
    expect(html).toContain('<strong>Shibuya</strong>');
    expect(html).not.toContain('<script>');
  });
});
