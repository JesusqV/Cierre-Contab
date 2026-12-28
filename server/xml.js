import { create } from 'xmlbuilder2';
import { amountToWords } from '../shared/calculations.js';

// Genera una base UBL 2.1 de factura siguiendo la estructura publicada por SUNAT.
// El archivo no incluye firma digital: debe firmarse y enviarse por el SEE del
// contribuyente, un PSE/OSE autorizado o el software que corresponda.

const NS = {
  xmlns: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2',
  'xmlns:cac': 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
  'xmlns:cbc': 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
  'xmlns:ds': 'http://www.w3.org/2000/09/xmldsig#',
  'xmlns:ext': 'urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2',
};

const COUNTRY_ATTRS = {
  listID: 'ISO 3166-1',
  listAgencyName: 'United Nations Economic Commission for Europe',
  listName: 'Country',
};

function el(parent, name, text, attrs) {
  const node = parent.ele(name, attrs || {});
  if (text !== undefined && text !== null) node.txt(String(text));
  return parent;
}

function amount(value, decimals = 2) {
  return Number(value || 0).toFixed(decimals);
}

function documentScheme(docType) {
  if (docType === 'RUC') return '6';
  if (docType === 'DNI') return '1';
  return '0';
}

function taxSchemeInfo(affectation) {
  if (affectation === 'exonerado') return { schemeId: '9997', name: 'EXO', typeCode: 'VAT' };
  if (affectation === 'inafecto') return { schemeId: '9998', name: 'INA', typeCode: 'FRE' };
  return { schemeId: '1000', name: 'IGV', typeCode: 'VAT' };
}

const AFFECTATION_REASON = { gravado: '10', exonerado: '20', inafecto: '30' };

function addTaxSubtotal(parent, { taxable, tax, affectation, currency, lineLevel = false }) {
  const subtotal = parent.ele('cac:TaxSubtotal');
  el(subtotal, 'cbc:TaxableAmount', amount(taxable), { currencyID: currency });
  el(subtotal, 'cbc:TaxAmount', amount(tax), { currencyID: currency });

  const category = subtotal.ele('cac:TaxCategory');
  if (lineLevel) {
    el(category, 'cbc:Percent', affectation === 'gravado' ? '18' : '0');
    el(category, 'cbc:TaxExemptionReasonCode', AFFECTATION_REASON[affectation] || '10', {
      listAgencyName: 'PE:SUNAT',
      listName: 'SUNAT:Codigo de Tipo de Afectación del IGV',
      listURI: 'urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo07',
    });
  }
  const scheme = category.ele('cac:TaxScheme');
  const info = taxSchemeInfo(affectation);
  el(scheme, 'cbc:ID', info.schemeId);
  el(scheme, 'cbc:Name', info.name);
  el(scheme, 'cbc:TaxTypeCode', info.typeCode);
}

function addIssuerAddress(partyLegal, issuer) {
  const address = partyLegal.ele('cac:RegistrationAddress');
  el(address, 'cbc:ID', issuer.ubigeo, {
    schemeAgencyName: 'PE:INEI',
    schemeName: 'Ubigeos',
  });
  el(address, 'cbc:AddressTypeCode', issuer.establishmentCode || '0000', {
    listAgencyName: 'PE:SUNAT',
    listName: 'Establecimientos anexos',
  });
  if (issuer.city) el(address, 'cbc:CityName', issuer.city);
  if (issuer.region) el(address, 'cbc:CountrySubentity', issuer.region);
  if (issuer.district) el(address, 'cbc:District', issuer.district);
  const addressLine = address.ele('cac:AddressLine');
  el(addressLine, 'cbc:Line', issuer.address || '-');
  const country = address.ele('cac:Country');
  el(country, 'cbc:IdentificationCode', 'PE', COUNTRY_ATTRS);
}

// Hora de emisión en hora de Perú (America/Lima), sin importar la zona del servidor.
function timeLima(value) {
  const date = new Date(value || Date.now());
  if (Number.isNaN(date.getTime())) return '12:00:00';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value || '00';
  return `${part('hour')}:${part('minute')}:${part('second')}`;
}

export function buildInvoiceXml(invoice) {
  const issuer = invoice.issuer;
  const client = invoice.client;
  const currency = invoice.currency;
  const detraction = invoice.detraction || null;
  const root = create({ version: '1.0', encoding: 'UTF-8' }).ele('Invoice', NS);

  // Espacio reservado para la firma digital (XMLDSig) que agrega el PSE/SEE.
  const extensions = root.ele('ext:UBLExtensions');
  extensions.ele('ext:UBLExtension').ele('ext:ExtensionContent');

  el(root, 'cbc:UBLVersionID', '2.1');
  el(root, 'cbc:CustomizationID', '2.0');
  el(root, 'cbc:ID', invoice.fullNumber);
  el(root, 'cbc:IssueDate', invoice.issueDate);
  el(root, 'cbc:IssueTime', timeLima(invoice.createdAt));
  if (invoice.paymentMethod === 'credito' && invoice.dueDate) {
    el(root, 'cbc:DueDate', invoice.dueDate);
  }
  // El tipo de operación va en @listID (catálogo 51): 0101 venta interna, 1001 con detracción.
  el(root, 'cbc:InvoiceTypeCode', '01', {
    listID: detraction ? '1001' : '0101',
    listAgencyName: 'PE:SUNAT',
    listName: 'Tipo de Documento',
    listURI: 'urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo01',
    listSchemeURI: 'urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo51',
    name: 'Tipo de Operacion',
  });
  el(root, 'cbc:Note', `SON ${amountToWords(invoice.total, currency).toUpperCase()}`, {
    languageLocaleID: '1000',
  });
  if (detraction) {
    el(root, 'cbc:Note', 'Operación sujeta al Sistema de Pago de Obligaciones Tributarias con el Gobierno Central', {
      languageLocaleID: '2006',
    });
  }
  el(root, 'cbc:DocumentCurrencyCode', currency, {
    listID: 'ISO 4217 Alpha',
    listName: 'Currency',
    listAgencyName: 'United Nations Economic Commission for Europe',
  });
  el(root, 'cbc:LineCountNumeric', invoice.lines.length);

  const signature = root.ele('cac:Signature');
  el(signature, 'cbc:ID', issuer.ruc);
  const signatory = signature.ele('cac:SignatoryParty');
  const signatoryId = signatory.ele('cac:PartyIdentification');
  el(signatoryId, 'cbc:ID', issuer.ruc);
  const signatoryName = signatory.ele('cac:PartyName');
  el(signatoryName, 'cbc:Name', issuer.legalName);
  const attachment = signature.ele('cac:DigitalSignatureAttachment');
  const external = attachment.ele('cac:ExternalReference');
  el(external, 'cbc:URI', '#SignatureSP');

  const supplier = root.ele('cac:AccountingSupplierParty').ele('cac:Party');
  const supplierId = supplier.ele('cac:PartyIdentification');
  el(supplierId, 'cbc:ID', issuer.ruc, {
    schemeID: '6',
    schemeName: 'Documento de Identidad',
    schemeAgencyName: 'PE:SUNAT',
    schemeURI: 'urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo06',
  });
  // El nombre comercial solo se informa si existe y es distinto de la razón social.
  if (issuer.tradeName && issuer.tradeName !== issuer.legalName) {
    const supplierName = supplier.ele('cac:PartyName');
    el(supplierName, 'cbc:Name', issuer.tradeName);
  }
  const supplierLegal = supplier.ele('cac:PartyLegalEntity');
  el(supplierLegal, 'cbc:RegistrationName', issuer.legalName);
  addIssuerAddress(supplierLegal, issuer);
  if (issuer.phone || issuer.email) {
    const contact = supplier.ele('cac:Contact');
    if (issuer.phone) el(contact, 'cbc:Telephone', issuer.phone);
    if (issuer.email) el(contact, 'cbc:ElectronicMail', issuer.email);
  }

  const customer = root.ele('cac:AccountingCustomerParty').ele('cac:Party');
  const customerId = customer.ele('cac:PartyIdentification');
  el(customerId, 'cbc:ID', client.docNumber, {
    schemeID: documentScheme(client.docType),
    schemeName: 'Documento de Identidad',
    schemeAgencyName: 'PE:SUNAT',
    schemeURI: 'urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo06',
  });
  const customerLegal = customer.ele('cac:PartyLegalEntity');
  el(customerLegal, 'cbc:RegistrationName', client.name);
  // La dirección del adquirente es opcional en la factura. Si se declara, se
  // envían el ubigeo y los datos de ubicación disponibles, con el mismo formato SUNAT.
  if (client.address || client.ubigeo) {
    const customerAddress = customerLegal.ele('cac:RegistrationAddress');
    if (client.ubigeo) {
      el(customerAddress, 'cbc:ID', client.ubigeo, {
        schemeAgencyName: 'PE:INEI',
        schemeName: 'Ubigeos',
      });
    }
    if (client.city) el(customerAddress, 'cbc:CityName', client.city);
    if (client.region) el(customerAddress, 'cbc:CountrySubentity', client.region);
    if (client.district) el(customerAddress, 'cbc:District', client.district);
    if (client.address) {
      const customerLine = customerAddress.ele('cac:AddressLine');
      el(customerLine, 'cbc:Line', client.address);
    }
    const customerCountry = customerAddress.ele('cac:Country');
    el(customerCountry, 'cbc:IdentificationCode', 'PE', COUNTRY_ATTRS);
  }
  if (client.phone || client.email) {
    const customerContact = customer.ele('cac:Contact');
    if (client.phone) el(customerContact, 'cbc:Telephone', client.phone);
    if (client.email) el(customerContact, 'cbc:ElectronicMail', client.email);
  }

  if (detraction) {
    const paymentMeans = root.ele('cac:PaymentMeans');
    el(paymentMeans, 'cbc:ID', 'Detraccion');
    el(paymentMeans, 'cbc:PaymentMeansCode', '001', {
      listName: 'Medio de pago',
      listAgencyName: 'PE:SUNAT',
      listURI: 'urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo59',
    });
    const account = paymentMeans.ele('cac:PayeeFinancialAccount');
    el(account, 'cbc:ID', detraction.account);

    const detractionTerms = root.ele('cac:PaymentTerms');
    el(detractionTerms, 'cbc:ID', 'Detraccion');
    el(detractionTerms, 'cbc:PaymentMeansID', detraction.code || '022', {
      schemeName: 'Codigo de detraccion',
      schemeAgencyName: 'PE:SUNAT',
      schemeURI: 'urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo54',
    });
    el(detractionTerms, 'cbc:PaymentPercent', Number(detraction.percent || 12).toFixed(2));
    el(detractionTerms, 'cbc:Amount', amount(detraction.amountPen), { currencyID: 'PEN' });
  }

  if (invoice.paymentMethod === 'credito') {
    const pending = detraction ? detraction.pendingAmount : invoice.total;
    const creditTerms = root.ele('cac:PaymentTerms');
    el(creditTerms, 'cbc:ID', 'FormaPago');
    el(creditTerms, 'cbc:PaymentMeansID', 'Credito');
    el(creditTerms, 'cbc:Amount', amount(pending), { currencyID: currency });

    const installment = root.ele('cac:PaymentTerms');
    el(installment, 'cbc:ID', 'FormaPago');
    el(installment, 'cbc:PaymentMeansID', 'Cuota001');
    el(installment, 'cbc:Amount', amount(pending), { currencyID: currency });
    el(installment, 'cbc:PaymentDueDate', invoice.dueDate || invoice.issueDate);
  } else {
    const cashTerms = root.ele('cac:PaymentTerms');
    el(cashTerms, 'cbc:ID', 'FormaPago');
    el(cashTerms, 'cbc:PaymentMeansID', 'Contado');
  }

  const taxTotal = root.ele('cac:TaxTotal');
  el(taxTotal, 'cbc:TaxAmount', amount(invoice.igv), { currencyID: currency });
  if (invoice.gravadoBase > 0) {
    addTaxSubtotal(taxTotal, {
      taxable: invoice.gravadoBase, tax: invoice.igv, affectation: 'gravado', currency,
    });
  }
  if (invoice.exoneradoBase > 0) {
    addTaxSubtotal(taxTotal, {
      taxable: invoice.exoneradoBase, tax: 0, affectation: 'exonerado', currency,
    });
  }
  if (invoice.inafectoBase > 0) {
    addTaxSubtotal(taxTotal, {
      taxable: invoice.inafectoBase, tax: 0, affectation: 'inafecto', currency,
    });
  }

  const total = root.ele('cac:LegalMonetaryTotal');
  el(total, 'cbc:LineExtensionAmount', amount(invoice.base), { currencyID: currency });
  el(total, 'cbc:TaxInclusiveAmount', amount(invoice.total), { currencyID: currency });
  el(total, 'cbc:PayableAmount', amount(invoice.total), { currencyID: currency });

  invoice.lines.forEach((line, index) => {
    const invoiceLine = root.ele('cac:InvoiceLine');
    el(invoiceLine, 'cbc:ID', index + 1);
    el(invoiceLine, 'cbc:InvoicedQuantity', line.quantity, { unitCode: line.unitCode || 'ZZ' });
    el(invoiceLine, 'cbc:LineExtensionAmount', amount(line.base), { currencyID: currency });

    const pricing = invoiceLine.ele('cac:PricingReference');
    const alternative = pricing.ele('cac:AlternativeConditionPrice');
    el(alternative, 'cbc:PriceAmount', amount(line.total / line.quantity, 10), { currencyID: currency });
    el(alternative, 'cbc:PriceTypeCode', '01', {
      listName: 'SUNAT:Indicador de Tipo de Precio',
      listAgencyName: 'PE:SUNAT',
      listURI: 'urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo16',
    });

    const lineTax = invoiceLine.ele('cac:TaxTotal');
    el(lineTax, 'cbc:TaxAmount', amount(line.igv), { currencyID: currency });
    addTaxSubtotal(lineTax, {
      taxable: line.base, tax: line.igv, affectation: line.affectation, currency, lineLevel: true,
    });

    const item = invoiceLine.ele('cac:Item');
    el(item, 'cbc:Description', line.description);

    const price = invoiceLine.ele('cac:Price');
    el(price, 'cbc:PriceAmount', amount(line.base / line.quantity, 10), { currencyID: currency });
  });

  return root.end({ prettyPrint: true, indent: '  ', newline: '\n' });
}
