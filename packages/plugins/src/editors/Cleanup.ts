'use strict';

import { css, html, LitElement, property, TemplateResult } from 'lit-element';

import { styles } from './templates/foundation.js';

import './cleanup/datasets-container.js';
import './cleanup/control-blocks-container.js';
import './cleanup/datatypes-container.js';

/** An editor [[`plugin`]] for cleaning SCL references and definitions. */
export default class Cleanup extends LitElement {
  /** The document being edited as provided to plugins by [[`OpenSCD`]]. */
  @property()
  doc!: XMLDocument;
  @property({ type: Number })
  editCount = -1;

  render(): TemplateResult {
    return html`
      <div class="cleanup">
        <cleanup-datasets .editCount=${this.editCount} .doc=${this.doc}></cleanup-datasets>
        <cleanup-control-blocks .editCount=${this.editCount} .doc=${this.doc}></cleanup-control-blocks>
        <cleanup-data-types .editCount=${this.editCount} .doc=${this.doc}></cleanup-data-types>
      </div>
    `;
  }

  static styles = css`
    ${styles}

    :host {
      display: flex;
      flex-direction: column;
      min-height: 0;
      container-type: inline-size;
    }

    cleanup-datasets,
    cleanup-control-blocks,
    cleanup-data-types {
      display: flex;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
    }

    .cleanup {
      display: grid;
      flex: 1;
      grid-template-columns: repeat(auto-fit, minmax(min(500px, 100%), 1fr));
      grid-auto-rows: 1fr;
      gap: 20px;
      min-height: 0;
      padding: 20px;
    }

    /* Two panels fit, so the third takes the full next row. */
    @container (max-width: 1579px) {
      .cleanup > :last-child {
        grid-column: 1 / -1;
      }
    }

    /* The control-block title is the long one, so that column gets the extra width. */
    @container (min-width: 1060px) and (max-width: 1579px) {
      .cleanup {
        grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
      }
    }

    @container (min-width: 1580px) {
      .cleanup {
        grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr) minmax(0, 1fr);
      }
    }
  `;
}
