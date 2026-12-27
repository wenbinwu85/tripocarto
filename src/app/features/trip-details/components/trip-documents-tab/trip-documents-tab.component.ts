import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  PLATFORM_ID,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {MatIconModule} from '@angular/material/icon';
import {
  DocumentType,
  Trip,
  TripDocument,
} from '../../../../core/models/trip.model';
import {I18nService} from '../../../../core/services/i18n.service';
import {
  MediaStorageService,
  formatByteSize,
} from '../../../../core/services/media-storage.service';
import {TripService} from '../../../../core/services/trip.service';
import {triggerAnchorDownload} from '../../../../core/utils/download.utils';
import {sanitizeHttpUrl} from '../../../../core/utils/sanitize.utils';

@Component({
  selector: 'app-trip-documents-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatIconModule],
  templateUrl: './trip-documents-tab.component.html',
})
export class TripDocumentsTabComponent implements OnDestroy {
  readonly trip = input.required<Trip>();
  readonly previewDocument = output<TripDocument>();

  private readonly tripService = inject(TripService);
  protected readonly mediaStorage = inject(MediaStorageService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly i18n = inject(I18nService);

  readonly copiedDocId = signal<string | null>(null);
  private copyResetTimer: ReturnType<typeof setTimeout> | null = null;

  readonly showAddDocument = signal(false);
  readonly newDocType = signal<DocumentType>('Flight');
  readonly newDocTitle = signal('');
  readonly newDocRef = signal('');
  readonly newDocUrl = signal('');
  readonly newDocNotes = signal('');
  readonly newDocFile = signal<File | null>(null);
  readonly newDocFileError = signal('');
  readonly isSavingDoc = signal(false);

  readonly editingDocId = signal<string | null>(null);
  readonly editDocType = signal<DocumentType>('Flight');
  readonly editDocTitle = signal('');
  readonly editDocRef = signal('');
  readonly editDocUrl = signal('');
  readonly editDocNotes = signal('');
  readonly editDocMediaId = signal<string | undefined>(undefined);
  readonly editDocFileName = signal<string | undefined>(undefined);
  readonly editDocMimeType = signal<string | undefined>(undefined);
  readonly editDocSizeBytes = signal<number | undefined>(undefined);
  readonly editDocNewFile = signal<File | null>(null);
  readonly editDocFileError = signal('');

  readonly newDocUrlInvalid = computed(() => {
    const raw = this.newDocUrl().trim();
    return raw.length > 0 && !sanitizeHttpUrl(raw);
  });

  readonly editDocUrlInvalid = computed(() => {
    const raw = this.editDocUrl().trim();
    return raw.length > 0 && !sanitizeHttpUrl(raw);
  });

  ngOnDestroy(): void {
    if (this.copyResetTimer) {
      clearTimeout(this.copyResetTimer);
      this.copyResetTimer = null;
    }
  }

  protected formatMediaSize(bytes: number): string {
    return formatByteSize(bytes);
  }

  protected getDocumentIcon(type: DocumentType): string {
    switch (type) {
      case 'Flight':
        return 'flight';
      case 'Train':
        return 'train';
      case 'Hotel':
        return 'hotel';
      case 'Car Rental':
        return 'directions_car';
      case 'Tour':
        return 'tour';
      case 'Visa':
        return 'badge';
      case 'Insurance':
        return 'verified_user';
      case 'Other':
      default:
        return 'description';
    }
  }

  protected copyReference(docId: string, ref: string): void {
    if (!this.isBrowser || !navigator.clipboard) return;
    navigator.clipboard
      .writeText(ref)
      .then(() => {
        this.copiedDocId.set(docId);
        if (this.copyResetTimer) {
          clearTimeout(this.copyResetTimer);
        }
        this.copyResetTimer = setTimeout(() => {
          this.copiedDocId.set(null);
        }, 1500);
      })
      .catch(() => {
        // Ignore clipboard permission errors
      });
  }

  protected onNewDocFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.newDocFileError.set('');
    const err = this.mediaStorage.validateDocumentFile(file);
    if (err === 'invalidType') {
      this.newDocFileError.set(this.i18n.t('docs.invalidAttachmentType'));
      return;
    }
    if (err === 'tooLarge') {
      this.newDocFileError.set(this.i18n.t('docs.attachmentTooLarge'));
      return;
    }
    this.newDocFile.set(file);
  }

  protected onEditDocFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.editDocFileError.set('');
    const err = this.mediaStorage.validateDocumentFile(file);
    if (err === 'invalidType') {
      this.editDocFileError.set(this.i18n.t('docs.invalidAttachmentType'));
      return;
    }
    if (err === 'tooLarge') {
      this.editDocFileError.set(this.i18n.t('docs.attachmentTooLarge'));
      return;
    }
    this.editDocNewFile.set(file);
  }

  protected removeEditDocAttachment(): void {
    this.editDocNewFile.set(null);
    this.editDocMediaId.set(undefined);
    this.editDocFileName.set(undefined);
    this.editDocMimeType.set(undefined);
    this.editDocSizeBytes.set(undefined);
    this.editDocFileError.set('');
  }

  protected cancelAddDocument(): void {
    this.newDocFile.set(null);
    this.newDocFileError.set('');
    this.showAddDocument.set(false);
  }

  protected cancelEditDocument(): void {
    this.editDocNewFile.set(null);
    this.editDocFileError.set('');
    this.editingDocId.set(null);
  }

  protected async addDocument(): Promise<void> {
    const title = this.newDocTitle().trim();
    if (!title || this.newDocUrlInvalid() || this.isSavingDoc()) return;

    this.isSavingDoc.set(true);
    try {
      let mediaMeta:
        | {mediaId: string; fileName: string; mimeType: string; sizeBytes: number}
        | undefined;
      const pendingFile = this.newDocFile();
      if (pendingFile) {
        mediaMeta = await this.mediaStorage.saveDocumentFile(pendingFile);
      }
      this.tripService.addTripDocument(this.trip().id, {
        title,
        type: this.newDocType(),
        referenceNumber: this.newDocRef().trim() || undefined,
        url: sanitizeHttpUrl(this.newDocUrl()),
        notes: this.newDocNotes().trim() || undefined,
        mediaId: mediaMeta?.mediaId,
        fileName: mediaMeta?.fileName,
        mimeType: mediaMeta?.mimeType,
        sizeBytes: mediaMeta?.sizeBytes,
      });
      this.newDocTitle.set('');
      this.newDocRef.set('');
      this.newDocUrl.set('');
      this.newDocNotes.set('');
      this.newDocFile.set(null);
      this.newDocFileError.set('');
      this.showAddDocument.set(false);
    } finally {
      this.isSavingDoc.set(false);
    }
  }

  protected startEditDocument(doc: TripDocument): void {
    this.cancelAddDocument();
    this.editDocType.set(doc.type);
    this.editDocTitle.set(doc.title);
    this.editDocRef.set(doc.referenceNumber ?? '');
    this.editDocUrl.set(doc.url ?? '');
    this.editDocNotes.set(doc.notes ?? '');
    this.editDocMediaId.set(doc.mediaId);
    this.editDocFileName.set(doc.fileName);
    this.editDocMimeType.set(doc.mimeType);
    this.editDocSizeBytes.set(doc.sizeBytes);
    this.editDocNewFile.set(null);
    this.editDocFileError.set('');
    this.editingDocId.set(doc.id);
  }

  protected async saveDocumentEdit(docId: string): Promise<void> {
    if (
      !this.editDocTitle().trim() ||
      this.editDocUrlInvalid() ||
      this.isSavingDoc()
    ) {
      return;
    }

    this.isSavingDoc.set(true);
    try {
      let mediaId = this.editDocMediaId();
      let fileName = this.editDocFileName();
      let mimeType = this.editDocMimeType();
      let sizeBytes = this.editDocSizeBytes();

      const pendingFile = this.editDocNewFile();
      if (pendingFile) {
        const saved = await this.mediaStorage.saveDocumentFile(pendingFile);
        mediaId = saved.mediaId;
        fileName = saved.fileName;
        mimeType = saved.mimeType;
        sizeBytes = saved.sizeBytes;
      }

      this.tripService.updateTripDocument(this.trip().id, docId, {
        type: this.editDocType(),
        title: this.editDocTitle(),
        referenceNumber: this.editDocRef(),
        url: sanitizeHttpUrl(this.editDocUrl()) ?? '',
        notes: this.editDocNotes(),
        mediaId,
        fileName,
        mimeType,
        sizeBytes,
      });
      this.editDocNewFile.set(null);
      this.editDocFileError.set('');
      this.editingDocId.set(null);
    } finally {
      this.isSavingDoc.set(false);
    }
  }

  protected async downloadDocumentAttachment(doc: TripDocument): Promise<void> {
    if (!doc.mediaId) return;
    const blobUrl = await this.mediaStorage.ensureObjectUrl(doc.mediaId);
    if (!blobUrl || !blobUrl.startsWith('blob:')) return;
    triggerAnchorDownload(blobUrl, doc.fileName || doc.title);
  }

  protected removeDocument(docId: string): void {
    this.tripService.removeTripDocument(this.trip().id, docId);
  }
}
