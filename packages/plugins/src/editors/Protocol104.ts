import {
  css,
  html,
  LitElement,
  property,
  query,
  TemplateResult,
} from 'lit-element';
import { get } from 'lit-translate';

import '@material/mwc-fab';
import '@material/mwc-radio';
import '@material/mwc-formfield';

import { RadioListItem } from '@material/mwc-list/mwc-radio-list-item';

import './protocol104/network-container.js';
import './protocol104/values-container.js';

import {
  newViewEvent,
  View,
  VIEW_EVENT_NAME,
  ViewEvent,
} from './protocol104/foundation/foundation.js';

import './protocol104/dialogs/dialog-manager.js';
import { DialogManager } from './protocol104/dialogs/dialog-manager.js';

/** Defining view outside the class, which makes it persistent. */
let selectedViewProtocol104Plugin: View = View.VALUES;

export default class Communication104Plugin extends LitElement {
  @property()
  doc!: XMLDocument;
  @property({ type: Number })
  editCount = -1;

  @query('#byValuesRadio')
  byValuesRadio!: RadioListItem;

  @query('#byNetworkRadio')
  byNetworkRadio!: RadioListItem;

  @query('div#containers')
  listDiv!: Element;

  @query('plugin-104-dialog-manager')
  dialogManager!: DialogManager;

  constructor() {
    super();

    this.addEventListener(VIEW_EVENT_NAME, (evt: ViewEvent) => {
      selectedViewProtocol104Plugin = evt.detail.view;
      this.requestUpdate();
    });
  }

  firstUpdated(): void {
    selectedViewProtocol104Plugin == View.VALUES
      ? this.byValuesRadio.setAttribute('checked', '')
      : this.byNetworkRadio.setAttribute('checked', '');
  }

  render(): TemplateResult {
    return html` <section>
      <plugin-104-dialog-manager></plugin-104-dialog-manager>
      <div>
        <mwc-formfield label="${get('protocol104.view.valuesView')}">
          <mwc-radio
            id="byValuesRadio"
            name="view"
            value="values"
            @checked=${() =>
              this.listDiv.dispatchEvent(newViewEvent(View.VALUES))}
          ></mwc-radio>
        </mwc-formfield>
        <mwc-formfield label="${get('protocol104.view.networkView')}">
          <mwc-radio
            id="byNetworkRadio"
            name="view"
            value="network"
            @checked=${() =>
              this.listDiv.dispatchEvent(newViewEvent(View.NETWORK))}
          ></mwc-radio>
        </mwc-formfield>
        <div id="containers">
          ${selectedViewProtocol104Plugin == View.VALUES
            ? html`<values-104-container
                .editCount=${this.editCount}
                .doc=${this.doc}
                .dialogManager=${this.dialogManager}
              ></values-104-container>`
            : html`<network-104-container
                .editCount=${this.editCount}
                .doc=${this.doc}
              ></network-104-container>`}
        </div>
      </div>
    </section>`;
  }

  static styles = css`
    section {
      padding: 8px 12px 16px;
    }
  `;
}
