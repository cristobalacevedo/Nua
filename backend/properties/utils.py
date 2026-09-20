import os
from io import BytesIO
from django.core.files.base import ContentFile
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from datetime import datetime

def generate_payment_receipt(payment):
    """
    Generates a PDF receipt for a specific payment and saves it to the model.
    """
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=letter)
    styles = getSampleStyleSheet()
    
    # Custom styles
    title_style = ParagraphStyle(
        'TitleStyle',
        parent=styles['Heading1'],
        fontSize=18,
        alignment=1, # Center
        spaceAfter=20
    )
    
    elements = []
    
    # Header
    elements.append(Paragraph("COMPROBANTE DE PAGO DE ARRIENDO", title_style))
    elements.append(Spacer(1, 12))
    
    # Receipt Info
    receipt_info = [
        ["Folio de Pago:", f"#{payment.id}"],
        ["Fecha de Emisión:", datetime.now().strftime("%d/%m/%Y %H:%M")],
        ["Fecha de Pago Real:", payment.payment_date.strftime("%d/%m/%Y") if payment.payment_date else "Pendiente"],
    ]
    
    t1 = Table(receipt_info, colWidths=[120, 200])
    t1.setStyle(TableStyle([
        ('FONTNAME', (0,0), (-1,-1), 'Helvetica'),
        ('FONTSIZE', (0,0), (-1,-1), 10),
        ('TEXTCOLOR', (0,0), (0,-1), colors.grey),
    ]))
    elements.append(t1)
    elements.append(Spacer(1, 20))
    
    # Main Details
    rental = payment.rental
    tenant = rental.tenant
    prop = rental.property
    
    # Translate month to Spanish
    months_es = {
        1: "Enero", 2: "Febrero", 3: "Marzo", 4: "Abril",
        5: "Mayo", 6: "Junio", 7: "Julio", 8: "Agosto",
        9: "Septiembre", 10: "Octubre", 11: "Noviembre", 12: "Diciembre"
    }
    month_name = months_es[payment.due_date.month]
    period_label = f"{month_name} {payment.due_date.year}"
    
    details = [
        ["ARRENDATARIO:", f"{tenant.name} {tenant.surname}"],
        ["RUT:", tenant.rut],
        ["PROPIEDAD:", f"{prop.street_name} {prop.num1}, {prop.town.name}"],
        ["MES DE ARRIENDO:", period_label],
        ["MONTO PAGADO:", f"${payment.amount:,.0f}".replace(',', '.')],
    ]
    
    t2 = Table(details, colWidths=[120, 300])
    t2.setStyle(TableStyle([
        ('FONTNAME', (0,0), (0,-1), 'Helvetica-Bold'),
        ('FONTSIZE', (0,0), (-1,-1), 11),
        ('BOTTOMPADDING', (0,0), (-1,-1), 10),
        ('GRID', (0,0), (-1,-1), 0.5, colors.grey),
        ('BACKGROUND', (0,0), (0,-1), colors.whitesmoke),
    ]))
    elements.append(t2)
    elements.append(Spacer(1, 40))
    
    # Footer
    elements.append(Paragraph("Gracias por su pago.", styles['Normal']))
    elements.append(Spacer(1, 10))
    elements.append(Paragraph("Este documento sirve como comprobante oficial de la transacción.", styles['Italic']))
    
    doc.build(elements)
    
    # Save to model
    filename = f"receipt_{payment.id}.pdf"
    payment.receipt_pdf.save(filename, ContentFile(buffer.getvalue()), save=False)
    payment.save()
    
    buffer.close()
