"""Catalogue of the messages the panel shows, used by `app.core.i18n`.

Each message is keyed by the text the code raises, with named `{arguments}` where
it has dynamic values. A new user-facing message needs an entry here
(tests/test_messages_i18n.py checks it).
"""

# Written in Spanish in the code: source -> (English, French).
_FROM_SPANISH: dict[str, tuple[str, str]] = {
    # Session and permissions
    "Solo superadministradores": ("Superadministrators only", "Réservé aux superadministrateurs"),
    "Módulo no disponible en organizaciones personales": (
        "Module not available for personal organizations",
        "Module non disponible pour les organisations personnelles",
    ),
    "Verificación anti-bot fallida": ("Anti-bot check failed", "Échec de la vérification anti-robot"),
    "El enlace no es válido o ya se ha utilizado": (
        "The link is invalid or has already been used",
        "Le lien n’est pas valide ou a déjà été utilisé",
    ),
    "El enlace ha caducado — solicita uno nuevo": (
        "The link has expired — request a new one",
        "Le lien a expiré — demandez-en un nouveau",
    ),
    "El email ya está verificado": (
        "The email address is already verified",
        "L’adresse e-mail est déjà vérifiée",
    ),
    "No tienes la verificación en dos pasos activada": (
        "You do not have two-step verification turned on",
        "La validation en deux étapes n’est pas activée sur votre compte",
    ),
    "La configuración ha caducado — vuelve a empezar para obtener un código QR nuevo": (
        "The setup has expired — start again to get a new QR code",
        "La configuration a expiré — recommencez pour obtenir un nouveau code QR",
    ),
    "Ya tienes la verificación en dos pasos activada — desactívala primero": (
        "You already have two-step verification turned on — turn it off first",
        "La validation en deux étapes est déjà activée — désactivez-la d’abord",
    ),
    "Ese usuario no tiene la verificación en dos pasos activada": (
        "That user does not have two-step verification turned on",
        "La validation en deux étapes n’est pas activée pour cet utilisateur",
    ),
    "No puedes desactivar tu propia cuenta": (
        "You cannot deactivate your own account",
        "Vous ne pouvez pas désactiver votre propre compte",
    ),
    "No puedes quitarte el rol de superadministrador a ti mismo": (
        "You cannot remove the superadministrator role from yourself",
        "Vous ne pouvez pas vous retirer le rôle de superadministrateur",
    ),
    "Solo un admin de la organización puede eliminarla": (
        "Only an organization admin can delete it",
        "Seul un administrateur de l’organisation peut la supprimer",
    ),
    "No puedes eliminar tu única organización — crea otra antes": (
        "You cannot delete your only organization — create another one first",
        "Vous ne pouvez pas supprimer votre seule organisation — créez-en d’abord une autre",
    ),
    # Email delivery
    "No hay ninguna cuenta de correo (SMTP) configurada. "
    "Configura una cuenta SMTP en Configuración → Email.": (
        "No email (SMTP) account is set up. Set up an SMTP account in Settings → Email.",
        "Aucun compte de messagerie (SMTP) n’est configuré. "
        "Configurez un compte SMTP dans Paramètres → E-mail.",
    ),
    "El servidor de correo ha rechazado el usuario o la contraseña. "
    "Revisa la cuenta SMTP en Configuración → Email.": (
        "The mail server rejected the username or password. Check the SMTP account in Settings → Email.",
        "Le serveur de messagerie a refusé l’identifiant ou le mot de passe. "
        "Vérifiez le compte SMTP dans Paramètres → E-mail.",
    ),
    "El servidor de correo ha rechazado la dirección del remitente. "
    "Revisa la cuenta SMTP en Configuración → Email.": (
        "The mail server rejected the sender address. Check the SMTP account in Settings → Email.",
        "Le serveur de messagerie a refusé l’adresse de l’expéditeur. "
        "Vérifiez le compte SMTP dans Paramètres → E-mail.",
    ),
    "El servidor de correo ha rechazado la dirección del destinatario. "
    "Comprueba que el email sea correcto.": (
        "The mail server rejected the recipient address. Check that the email address is correct.",
        "Le serveur de messagerie a refusé l’adresse du destinataire. "
        "Vérifiez que l’adresse e-mail est correcte.",
    ),
    "El servidor de correo no ha respondido a tiempo. "
    "Inténtalo de nuevo y, si se repite, revisa la cuenta SMTP en Configuración → Email.": (
        "The mail server did not respond in time. Try again and, if it happens again, "
        "check the SMTP account in Settings → Email.",
        "Le serveur de messagerie n’a pas répondu à temps. Réessayez et, si le problème persiste, "
        "vérifiez le compte SMTP dans Paramètres → E-mail.",
    ),
    "No se ha podido conectar con el servidor de correo. "
    "Comprueba el servidor y el puerto. Revisa la cuenta SMTP en Configuración → Email.": (
        "Could not connect to the mail server. Check the server and port. "
        "Check the SMTP account in Settings → Email.",
        "Impossible de se connecter au serveur de messagerie. Vérifiez le serveur et le port. "
        "Vérifiez le compte SMTP dans Paramètres → E-mail.",
    ),
    "No se ha podido enviar el correo. Revisa la cuenta SMTP en Configuración → Email.": (
        "Could not send the email. Check the SMTP account in Settings → Email.",
        "Impossible d’envoyer l’e-mail. Vérifiez le compte SMTP dans Paramètres → E-mail.",
    ),
    # Categories
    "El nombre es obligatorio": ("The name is required", "Le nom est obligatoire"),
    "El nombre no puede superar {max} caracteres": (
        "The name cannot be longer than {max} characters",
        "Le nom ne peut pas dépasser {max} caractères",
    ),
    "«Sin categoría» es un nombre reservado": (
        "“Sin categoría” is a reserved name",
        "« Sin categoría » est un nom réservé",
    ),
    "La cuenta contable no puede superar {max} caracteres": (
        "The ledger account cannot be longer than {max} characters",
        "Le compte comptable ne peut pas dépasser {max} caractères",
    ),
    "La categoría está en uso ({items}). Elige otra a la que mover todo.": (
        "The category is in use ({items}). Choose another one to move everything to.",
        "La catégorie est utilisée ({items}). Choisissez-en une autre vers laquelle tout déplacer.",
    ),
    "{count} movimiento": ("{count} transaction", "{count} opération"),
    "{count} movimientos": ("{count} transactions", "{count} opérations"),
    "{count} regla": ("{count} rule", "{count} règle"),
    "{count} reglas": ("{count} rules", "{count} règles"),
    "{count} gasto": ("{count} expense", "{count} dépense"),
    "{count} gastos": ("{count} expenses", "{count} dépenses"),
    "{count} contacto": ("{count} contact", "{count} contact"),
    "{count} contactos": ("{count} contacts", "{count} contacts"),
    "{count} servicio": ("{count} service", "{count} service"),
    "{count} servicios": ("{count} services", "{count} services"),
    "{count} regla de conciliación": (
        "{count} reconciliation rule",
        "{count} règle de rapprochement",
    ),
    "{count} reglas de conciliación": (
        "{count} reconciliation rules",
        "{count} règles de rapprochement",
    ),
    "{count} conciliación": ("{count} reconciliation", "{count} rapprochement"),
    "{count} conciliaciones": ("{count} reconciliations", "{count} rapprochements"),
    "Las categorías se están modificando ahora mismo; vuelve a intentarlo": (
        "Categories are being changed right now; try again",
        "Les catégories sont en cours de modification ; réessayez",
    ),
    "Ya existe una categoría llamada «{name}»": (
        "A category called “{name}” already exists",
        "Une catégorie nommée « {name} » existe déjà",
    ),
    "No se puede fusionar una categoría consigo misma": (
        "A category cannot be merged with itself",
        "Une catégorie ne peut pas être fusionnée avec elle-même",
    ),
    "La categoría de destino no existe": (
        "The destination category does not exist",
        "La catégorie de destination n’existe pas",
    ),
    "Solo se puede fusionar con una categoría del mismo tipo. Cambia antes el tipo.": (
        "You can only merge with a category of the same type. Change the type first.",
        "La fusion n’est possible qu’avec une catégorie du même type. Changez d’abord le type.",
    ),
    "La categoría acaba de usarse; vuelve a intentarlo": (
        "The category has just been used; try again",
        "La catégorie vient d’être utilisée ; réessayez",
    ),
    "La categoría superior no existe": (
        "The parent category does not exist",
        "La catégorie parente n’existe pas",
    ),
    "Una categoría no puede colgar de sí misma": (
        "A category cannot be its own parent",
        "Une catégorie ne peut pas être sa propre catégorie parente",
    ),
    "No se puede cambiar a ingreso: la usa {count} gasto": (
        "Cannot change to income: {count} expense uses it",
        "Impossible de passer en revenu : {count} dépense l’utilise",
    ),
    "No se puede cambiar a ingreso: la usan {count} gastos": (
        "Cannot change to income: {count} expenses use it",
        "Impossible de passer en revenu : {count} dépenses l’utilisent",
    ),
    "No se puede cambiar a gasto: la usa {count} servicio": (
        "Cannot change to expense: {count} service uses it",
        "Impossible de passer en dépense : {count} service l’utilise",
    ),
    "No se puede cambiar a gasto: la usan {count} servicios": (
        "Cannot change to expense: {count} services use it",
        "Impossible de passer en dépense : {count} services l’utilisent",
    ),
    # Contracts and signing
    "El archivo está vacío": ("The file is empty", "Le fichier est vide"),
    "{filename} supera el límite de {max} MB": (
        "{filename} is over the {max} MB limit",
        "{filename} dépasse la limite de {max} Mo",
    ),
    "El archivo no es un PDF": ("The file is not a PDF", "Le fichier n’est pas un PDF"),
    "El PDF no tiene páginas": ("The PDF has no pages", "Le PDF ne contient aucune page"),
    "El PDF tiene {pages} páginas (máximo {max})": (
        "The PDF has {pages} pages (maximum {max})",
        "Le PDF contient {pages} pages (maximum {max})",
    ),
    "La firma debe ser una imagen PNG": (
        "The signature must be a PNG image",
        "La signature doit être une image PNG",
    ),
    "La imagen de la firma es demasiado grande": (
        "The signature image is too large",
        "L’image de la signature est trop volumineuse",
    ),
    "La firma no es una imagen válida": (
        "The signature is not a valid image",
        "La signature n’est pas une image valide",
    ),
    "No se ha podido leer el PDF: {reason}": (
        "Could not read the PDF: {reason}",
        "Impossible de lire le PDF : {reason}",
    ),
    "No se ha podido abrir el PDF: {reason}": (
        "Could not open the PDF: {reason}",
        "Impossible d’ouvrir le PDF : {reason}",
    ),
    "La página {page} tiene un tamaño no válido": (
        "Page {page} has an invalid size",
        "La page {page} a une taille non valide",
    ),
    "La página no existe": ("The page does not exist", "La page n’existe pas"),
    "El PDF está protegido con contraseña": (
        "The PDF is password-protected",
        "Le PDF est protégé par un mot de passe",
    ),
    "Documento no encontrado": ("Document not found", "Document introuvable"),
    "Debes aceptar el aviso legal para firmar": (
        "You must accept the legal notice to sign",
        "Vous devez accepter la mention légale pour signer",
    ),
    "Este documento ya no admite firmas": (
        "This document can no longer be signed",
        "Ce document ne peut plus être signé",
    ),
    "El formulario contiene campos que no existen": (
        "The form contains fields that do not exist",
        "Le formulaire contient des champs qui n’existent pas",
    ),
    "Este documento ya no admite cambios": (
        "This document can no longer be changed",
        "Ce document ne peut plus être modifié",
    ),
    "El documento firmado todavía no está disponible": (
        "The signed document is not available yet",
        "Le document signé n’est pas encore disponible",
    ),
    "Falta la firma": ("The signature is missing", "La signature est manquante"),
    "Marca la casilla «{label}»": ("Tick the box “{label}”", "Cochez la case « {label} »"),
    "Rellena el campo «{label}»": ("Fill in the field “{label}”", "Remplissez le champ « {label} »"),
    "El texto introducido es demasiado largo": (
        "The text entered is too long",
        "Le texte saisi est trop long",
    ),
    "La fecha no tiene un formato válido": (
        "The date format is not valid",
        "Le format de la date n’est pas valide",
    ),
    "Contacto no encontrado": ("Contact not found", "Contact introuvable"),
    "Solo se pueden eliminar contratos en borrador": (
        "Only draft contracts can be deleted",
        "Seuls les contrats en brouillon peuvent être supprimés",
    ),
    "El contrato no tiene documento": (
        "The contract has no document",
        "Le contrat n’a pas de document",
    ),
    "Hay firmantes repetidos con el mismo correo": (
        "Some signers share the same email address",
        "Plusieurs signataires ont la même adresse e-mail",
    ),
    "Sube primero el PDF del contrato": (
        "Upload the contract PDF first",
        "Importez d’abord le PDF du contrat",
    ),
    "Solo se pueden anular contratos pendientes de firma": (
        "Only contracts awaiting signature can be voided",
        "Seuls les contrats en attente de signature peuvent être annulés",
    ),
    "El campo apunta a un firmante que no existe": (
        "The field refers to a signer that does not exist",
        "Le champ renvoie à un signataire qui n’existe pas",
    ),
    "Contrato no encontrado": ("Contract not found", "Contrat introuvable"),
    "Solo se pueden modificar contratos en borrador": (
        "Only draft contracts can be edited",
        "Seuls les contrats en brouillon peuvent être modifiés",
    ),
    "Este documento ya ha sido firmado o rechazado": (
        "This document has already been signed or declined",
        "Ce document a déjà été signé ou refusé",
    ),
    "La página {page} no existe en el documento": (
        "Page {page} does not exist in the document",
        "La page {page} n’existe pas dans le document",
    ),
    "El campo debe tener un tamaño mayor que cero": (
        "The field must be larger than zero",
        "Le champ doit avoir une taille supérieure à zéro",
    ),
    "El campo se sale de los límites de la página": (
        "The field goes beyond the page edges",
        "Le champ dépasse les limites de la page",
    ),
    "El contrato ya ha sido enviado": (
        "The contract has already been sent",
        "Le contrat a déjà été envoyé",
    ),
    "Añade al menos un firmante": ("Add at least one signer", "Ajoutez au moins un signataire"),
    "Falta el documento original del contrato": (
        "The original contract document is missing",
        "Le document original du contrat est manquant",
    ),
    "El firmante {name} no tiene correo electrónico": (
        "Signer {name} has no email address",
        "Le signataire {name} n’a pas d’adresse e-mail",
    ),
    "El firmante {name} no tiene ningún campo de firma asignado": (
        "Signer {name} has no signature field assigned",
        "Aucun champ de signature n’est attribué au signataire {name}",
    ),
    # Invoices and quotes
    "Emite la factura antes de enviarla.": (
        "Issue the invoice before sending it.",
        "Émettez la facture avant de l’envoyer.",
    ),
    "Emite el presupuesto antes de enviarlo.": (
        "Issue the quote before sending it.",
        "Émettez le devis avant de l’envoyer.",
    ),
    "El contacto no tiene email. Añádelo en su ficha o indica un destinatario.": (
        "The contact has no email address. Add it to their record or enter a recipient.",
        "Le contact n’a pas d’adresse e-mail. Ajoutez-la à sa fiche ou indiquez un destinataire.",
    ),
    "Solo se pueden borrar borradores. Anula la factura o emite un abono.": (
        "Only drafts can be deleted. Void the invoice or issue a credit note.",
        "Seuls les brouillons peuvent être supprimés. Annulez la facture ou émettez un avoir.",
    ),
    # Connected applications (consent screen)
    "Aplicación registrada": ("Application registered", "Application enregistrée"),
    "Aplicación eliminada": ("Application deleted", "Application supprimée"),
    "Aplicación no encontrada": ("Application not found", "Application introuvable"),
    "Esta solicitud de autorización ha caducado": (
        "This authorization request has expired",
        "Cette demande d’autorisation a expiré",
    ),
    "Esta solicitud de autorización ya fue respondida": (
        "This authorization request has already been answered",
        "Une réponse a déjà été donnée à cette demande d’autorisation",
    ),
    "Elige una organización": ("Choose an organization", "Choisissez une organisation"),
    "No eres miembro de esa organización": (
        "You are not a member of that organization",
        "Vous n’êtes pas membre de cette organisation",
    ),
    "Selecciona al menos un permiso": (
        "Select at least one permission",
        "Sélectionnez au moins une autorisation",
    ),
    "Conexión no encontrada": ("Connection not found", "Connexion introuvable"),
    "Conexión revocada": ("Connection revoked", "Connexion révoquée"),
    "Facturación": ("Invoicing", "Facturation"),
    "Importar pedidos de proyectos como borradores, sin emitir ni enviar": (
        "Import project orders as drafts without issuing or sending them",
        "Importer les commandes des projets en brouillons sans les émettre ni les envoyer",
    ),
    "Contactos y catálogo": ("Contacts and catalog", "Contacts et catalogue"),
    "Banca y tesorería": ("Banking and treasury", "Banque et trésorerie"),
    "Contabilidad": ("Accounting", "Comptabilité"),
    "Proyectos": ("Projects", "Projets"),
    "Ver facturas, abonos, presupuestos y gastos": (
        "View invoices, credit notes, quotes and expenses",
        "Consulter les factures, avoirs, devis et dépenses",
    ),
    "Crear y modificar borradores, emitir y enviar documentos": (
        "Create and edit drafts, issue and send documents",
        "Créer et modifier des brouillons, émettre et envoyer des documents",
    ),
    "Ver clientes, proveedores, servicios e impuestos": (
        "View customers, suppliers, services and taxes",
        "Consulter les clients, fournisseurs, services et taxes",
    ),
    "Crear y modificar contactos y servicios. Los administradores pueden crear series": (
        "Create and edit contacts and services. Administrators can create number series",
        "Créer et modifier des contacts et des services. Les administrateurs peuvent créer des séries",
    ),
    "Ver movimientos bancarios, saldos y conciliación": (
        "View bank transactions, balances and reconciliation",
        "Consulter les opérations bancaires, les soldes et le rapprochement",
    ),
    "Categorizar movimientos y conciliarlos con documentos": (
        "Categorize transactions and reconcile them with documents",
        "Catégoriser les opérations et les rapprocher avec des documents",
    ),
    "Ver diario, mayor, balances e informes fiscales": (
        "View the journal, ledger, balances and tax reports",
        "Consulter le journal, le grand livre, les balances et les rapports fiscaux",
    ),
    "Crear asientos manuales en el diario": (
        "Create manual journal entries",
        "Créer des écritures manuelles dans le journal",
    ),
    "Ver proyectos, horas dedicadas y rentabilidad": (
        "View projects, time spent and profitability",
        "Consulter les projets, les heures passées et la rentabilité",
    ),
    "Imputar y aprobar horas, y facturarlas": (
        "Log and approve hours, and invoice them",
        "Saisir et approuver des heures, et les facturer",
    ),
    # Payroll and projects
    "Ese usuario ya está enlazado a otro empleado": (
        "That user is already linked to another employee",
        "Cet utilisateur est déjà associé à un autre employé",
    ),
    "El proyecto no tiene cliente; indica uno para poder facturar": (
        "The project has no customer; choose one to be able to invoice",
        "Le projet n’a pas de client ; indiquez-en un pour pouvoir facturer",
    ),
    "Un hito ya facturado no se puede editar": (
        "An invoiced milestone cannot be edited",
        "Un jalon déjà facturé ne peut pas être modifié",
    ),
    "Un hito ya facturado no se puede borrar": (
        "An invoiced milestone cannot be deleted",
        "Un jalon déjà facturé ne peut pas être supprimé",
    ),
    "No hay horas aprobadas pendientes de facturar": (
        "There are no approved hours waiting to be invoiced",
        "Aucune heure approuvée n’est en attente de facturation",
    ),
    "1 imputaciones no tienen tarifa; corrígelas o exclúyelas": (
        "1 time entry has no rate; fix it or exclude it",
        "1 saisie de temps n’a pas de tarif ; corrigez-la ou excluez-la",
    ),
    "{count} imputaciones no tienen tarifa; corrígelas o exclúyelas": (
        "{count} time entries have no rate; fix or exclude them",
        "{count} saisies de temps n’ont pas de tarif ; corrigez-les ou excluez-les",
    ),
    "Alguna de esas horas acaba de facturarse; vuelve a intentarlo": (
        "Some of those hours have just been invoiced; try again",
        "Certaines de ces heures viennent d’être facturées ; réessayez",
    ),
    "Elige al menos un hito": ("Choose at least one milestone", "Choisissez au moins un jalon"),
    "Algún hito ya está facturado o no existe": (
        "A milestone is already invoiced or does not exist",
        "Un jalon est déjà facturé ou n’existe pas",
    ),
    "Alguno de esos hitos acaba de facturarse; vuelve a intentarlo": (
        "Some of those milestones have just been invoiced; try again",
        "Certains de ces jalons viennent d’être facturés ; réessayez",
    ),
    "Ya existe un proyecto con el código '{code}'": (
        "A project with the code '{code}' already exists",
        "Un projet avec le code '{code}' existe déjà",
    ),
    "El proyecto ya tiene facturación asociada; archívalo en lugar de borrarlo": (
        "The project already has invoicing linked to it; archive it instead of deleting it",
        "Des factures sont liées à ce projet ; archivez-le au lieu de le supprimer",
    ),
    "El reorden debe incluir todas las columnas del proyecto": (
        "The new order must include every column of the project",
        "Le nouvel ordre doit inclure toutes les colonnes du projet",
    ),
    "La columna tiene tareas; muévelas antes de borrarla": (
        "The column has tasks; move them before deleting it",
        "La colonne contient des tâches ; déplacez-les avant de la supprimer",
    ),
    "El empleado ya forma parte del proyecto": (
        "The employee is already part of the project",
        "L’employé fait déjà partie du projet",
    ),
    "Solo puedes imputar horas a tu propio empleado": (
        "You can only log hours for your own employee record",
        "Vous ne pouvez saisir des heures que pour votre propre fiche employé",
    ),
    "Las horas ya facturadas no se pueden modificar": (
        "Invoiced hours cannot be changed",
        "Les heures déjà facturées ne peuvent pas être modifiées",
    ),
    "Las horas aprobadas solo las edita un contable": (
        "Only an accountant can edit approved hours",
        "Seul un comptable peut modifier les heures approuvées",
    ),
    "Solo puedes editar tus propias horas": (
        "You can only edit your own hours",
        "Vous ne pouvez modifier que vos propres heures",
    ),
    "No hay horas que aprobar": (
        "There are no hours to approve",
        "Il n’y a aucune heure à approuver",
    ),
    "Alguna de las horas ya no está en borrador": (
        "Some of the hours are no longer drafts",
        "Certaines heures ne sont plus en brouillon",
    ),
    "Ya tienes un temporizador en marcha": (
        "You already have a timer running",
        "Vous avez déjà un chronomètre en cours",
    ),
    "No hay ningún temporizador en marcha": (
        "There is no timer running",
        "Aucun chronomètre n’est en cours",
    ),
    "Tu usuario no está enlazado a ningún empleado; enlázalo en su ficha": (
        "Your user is not linked to any employee; link it from the employee record",
        "Votre utilisateur n’est associé à aucun employé ; associez-le depuis la fiche de l’employé",
    ),
    # Reconciliation
    "Las sugerencias de conciliación con IA están desactivadas": (
        "AI reconciliation suggestions are turned off",
        "Les suggestions de rapprochement par IA sont désactivées",
    ),
    "Un documento del grupo ya no está abierto — vuelve a ejecutar el motor para refrescar sugerencias": (
        "A document in the group is no longer open — run the engine again to refresh suggestions",
        "Un document du groupe n’est plus ouvert — relancez le moteur pour actualiser les suggestions",
    ),
    "account_code es obligatorio para una conciliación contable": (
        "account_code is required for a ledger reconciliation",
        "account_code est obligatoire pour un rapprochement comptable",
    ),
    "Cuenta contable desconocida o inactiva: {code}": (
        "Unknown or inactive ledger account: {code}",
        "Compte comptable inconnu ou inactif : {code}",
    ),
    "La cuenta {code} aún no está habilitada para conciliación directa": (
        "Account {code} is not enabled for direct reconciliation yet",
        "Le compte {code} n’est pas encore activé pour le rapprochement direct",
    ),
    "Una conciliación contable sólo salda cuentas de balance, no de gasto/ingreso": (
        "A ledger reconciliation only settles balance sheet accounts, not expense or income accounts",
        "Un rapprochement comptable ne solde que des comptes de bilan, pas de charges ni de produits",
    ),
    "No se puede conciliar una cuenta contra su propia cuenta de banco": (
        "A bank account cannot be reconciled against its own ledger account",
        "Un compte bancaire ne peut pas être rapproché avec son propre compte comptable",
    ),
    "El documento sugerido ya no está abierto (probablemente se pagó con otro movimiento) — "
    "vuelve a ejecutar el motor para refrescar sugerencias": (
        "The suggested document is no longer open (it was probably paid with another transaction) — "
        "run the engine again to refresh suggestions",
        "Le document suggéré n’est plus ouvert (il a probablement été payé par une autre opération) — "
        "relancez le moteur pour actualiser les suggestions",
    ),
    "Indica el tipo de retirada (préstamo / remuneración)": (
        "Choose the type of withdrawal (loan / remuneration)",
        "Indiquez le type de retrait (prêt / rémunération)",
    ),
    "Una remuneración se registra vía nómina, no contra 551": (
        "Remuneration is recorded through payroll, not against 551",
        "Une rémunération s’enregistre via la paie, et non sur le compte 551",
    ),
    "Falta el socio (contact_id)": (
        "The partner is missing (contact_id)",
        "L’associé est manquant (contact_id)",
    ),
    "Socio no encontrado": ("Partner not found", "Associé introuvable"),
    "amount_applied fuera de rango": ("amount_applied out of range", "amount_applied hors limites"),
    "Un pago a cuenta tiene que ser una salida de dinero": (
        "A payment on account must be money going out",
        "Un acompte versé doit être une sortie d’argent",
    ),
    "Un pago a cuenta se concilia por el importe completo": (
        "A payment on account is reconciled for the full amount",
        "Un acompte se rapproche pour son montant total",
    ),
    "La cuenta {code} no tiene saldo pendiente que saldar": (
        "Account {code} has no outstanding balance to settle",
        "Le compte {code} n’a aucun solde à régler",
    ),
    "El movimiento ({amount}) no cuadra con el saldo pendiente de {code} ({balance}); "
    "no puede saldarse contra esta cuenta": (
        "The transaction ({amount}) does not match the outstanding balance of {code} ({balance}); "
        "it cannot be settled against this account",
        "L’opération ({amount}) ne correspond pas au solde restant de {code} ({balance}) ; "
        "elle ne peut pas être réglée sur ce compte",
    ),
    "Falta la nómina (target_id) a saldar": (
        "The payroll to settle is missing (target_id)",
        "La paie à régler est manquante (target_id)",
    ),
    "Nómina no encontrada": ("Payroll not found", "Paie introuvable"),
    "Importe fuera de rango (pendiente {balance})": (
        "Amount out of range (outstanding {balance})",
        "Montant hors limites (restant dû {balance})",
    ),
}

# Written in English in the code: source -> (Spanish, French).
_FROM_ENGLISH: dict[str, tuple[str, str]] = {
    "Check the project, customer, tax and description": (
        "Revisa el proyecto, el cliente, el impuesto y el concepto",
        "Vérifiez le projet, le client, la taxe et la description",
    ),
    "Stripe payment not found": ("Cobro de Stripe no encontrado", "Paiement Stripe introuvable"),
    "Unsupported Stripe currency": ("Moneda de Stripe no admitida", "Devise Stripe non prise en charge"),
    "Use the endpoint signing secret starting with whsec_": (
        "Usa el secreto de firma del webhook que empieza por whsec_",
        "Utilisez le secret de signature du webhook commençant par whsec_",
    ),
    "Choose a non-negative sales tax": (
        "Elige un impuesto de venta con un tipo igual o superior a cero",
        "Choisissez une taxe de vente dont le taux est positif ou nul",
    ),
    "This payment is no longer pending in the selected mode": (
        "Este cobro ya no está pendiente en el modo seleccionado",
        "Ce paiement n’est plus en attente dans le mode sélectionné",
    ),
    "This order was already imported with different details": (
        "Este pedido ya se importó con datos distintos",
        "Cette commande a déjà été importée avec d’autres données",
    ),
    "The original order draft was deleted": (
        "El borrador original del pedido fue eliminado", "Le brouillon initial de la commande a été supprimé",
    ),
    "Orders need an active billable project with its own invoice series": (
        "Los pedidos requieren un proyecto activo y facturable con una serie de facturas asignada",
        "Les commandes nécessitent un projet actif et facturable avec une série de factures attribuée",
    ),
    "The order currency does not match the project": (
        "La moneda del pedido no coincide con la del proyecto",
        "La devise de la commande diffère de celle du projet",
    ),
    "The order total does not match the calculated total": (
        "El total del pedido no coincide con el total calculado",
        "Le total de la commande diffère du total calculé",
    ),
    # HTTP
    "Bad request": ("Petición no válida", "Requête non valide"),
    "Not found": ("No encontrado", "Introuvable"),
    "Conflict": ("Conflicto", "Conflit"),
    "Forbidden": ("Acceso denegado", "Accès refusé"),
    "Invalid state": ("Estado no válido", "État non valide"),
    "Not Found": ("No encontrado", "Introuvable"),
    "Method Not Allowed": ("Método no permitido", "Méthode non autorisée"),
    "There was an error parsing the body": (
        "No se ha podido leer el contenido de la petición",
        "Impossible de lire le contenu de la requête",
    ),
    "Conflict: resource already exists": (
        "Conflicto: el elemento ya existe",
        "Conflit : l’élément existe déjà",
    ),
    "Too many requests, please slow down and try again later.": (
        "Demasiadas peticiones; espera un momento y vuelve a intentarlo.",
        "Trop de requêtes. Patientez un instant avant de réessayer.",
    ),
    # Session, users and organizations
    "Not authenticated": ("No has iniciado sesión", "Vous n’êtes pas connecté"),
    "User disabled": ("Usuario desactivado", "Utilisateur désactivé"),
    "No organization membership": (
        "No perteneces a ninguna organización",
        "Vous n’appartenez à aucune organisation",
    ),
    "Invalid or expired token": ("Token no válido o caducado", "Jeton non valide ou expiré"),
    "Insufficient role": ("Tu rol no permite esta acción", "Votre rôle ne permet pas cette action"),
    "Invalid credentials": ("Email o contraseña incorrectos", "E-mail ou mot de passe incorrect"),
    "No refresh token": ("La sesión no se puede renovar", "La session ne peut pas être renouvelée"),
    "Invalid refresh token": (
        "La sesión ya no es válida",
        "La session n’est plus valide",
    ),
    "Current password is incorrect": (
        "La contraseña actual no es correcta",
        "Le mot de passe actuel est incorrect",
    ),
    "Invalid TOTP code": ("Código de verificación no válido", "Code de validation non valide"),
    "TOTP code required or invalid": (
        "Falta el código de verificación o no es válido",
        "Code de validation manquant ou non valide",
    ),
    "Email already registered": ("Ese email ya está registrado", "Cette adresse e-mail est déjà utilisée"),
    "User not found": ("Usuario no encontrado", "Utilisateur introuvable"),
    "Owner user not found": (
        "Usuario propietario no encontrado",
        "Utilisateur propriétaire introuvable",
    ),
    "The organization must keep at least one admin": (
        "La organización debe conservar al menos un administrador",
        "L’organisation doit conserver au moins un administrateur",
    ),
    "Membership not found": ("Miembro no encontrado", "Membre introuvable"),
    "Invitation not found": ("Invitación no encontrada", "Invitation introuvable"),
    "Only pending invitations can be revoked": (
        "Solo se pueden revocar invitaciones pendientes",
        "Seules les invitations en attente peuvent être révoquées",
    ),
    "Invitation is no longer valid": (
        "La invitación ya no es válida",
        "L’invitation n’est plus valide",
    ),
    "Invitation has expired": ("La invitación ha caducado", "L’invitation a expiré"),
    "Not a member of that organization": (
        "No eres miembro de esa organización",
        "Vous n’êtes pas membre de cette organisation",
    ),
    "Name and password are required to register": (
        "El nombre y la contraseña son obligatorios para registrarse",
        "Le nom et le mot de passe sont obligatoires pour s’inscrire",
    ),
    "Password must be at least {min} characters": (
        "La contraseña debe tener al menos {min} caracteres",
        "Le mot de passe doit contenir au moins {min} caractères",
    ),
    "Already a member of this organization": (
        "Ya eres miembro de esta organización",
        "Vous êtes déjà membre de cette organisation",
    ),
    # Accounting
    "Account code {code} already exists": (
        "El código de cuenta {code} ya existe",
        "Le code de compte {code} existe déjà",
    ),
    "Account not found": ("Cuenta no encontrada", "Compte introuvable"),
    "A journal entry needs at least two lines": (
        "Un asiento necesita al menos dos líneas",
        "Une écriture doit comporter au moins deux lignes",
    ),
    "Journal entry does not balance: debit {debit} != credit {credit}": (
        "El asiento no cuadra: debe {debit} != haber {credit}",
        "L’écriture n’est pas équilibrée : débit {debit} != crédit {credit}",
    ),
    "Journal entry amounts must be greater than zero": (
        "Los importes del asiento deben ser mayores que cero",
        "Les montants de l’écriture doivent être supérieurs à zéro",
    ),
    "Journal line debit/credit must not be negative": (
        "El debe y el haber de una línea no pueden ser negativos",
        "Le débit et le crédit d’une ligne ne peuvent pas être négatifs",
    ),
    "Unknown account code(s): {codes}": (
        "Códigos de cuenta desconocidos: {codes}",
        "Codes de compte inconnus : {codes}",
    ),
    "Supplier contact not found": ("Proveedor no encontrado", "Fournisseur introuvable"),
    # AI
    "Anthropic API key not configured": (
        "La clave de la API de Anthropic no está configurada",
        "La clé API Anthropic n’est pas configurée",
    ),
    "AI fallback returned no JSON object": (
        "La IA no ha devuelto un resultado legible",
        "L’IA n’a pas renvoyé de résultat exploitable",
    ),
    "AI monthly budget exhausted ({spent}€ / {budget}€)": (
        "Presupuesto mensual de IA agotado ({spent}€ / {budget}€)",
        "Budget mensuel d’IA épuisé ({spent}€ / {budget}€)",
    ),
    # Banking and imports
    "This exact file was already imported on {date}": (
        "Este mismo archivo ya se importó el {date}",
        "Ce même fichier a déjà été importé le {date}",
    ),
    "Unknown mapped fields: {fields}": (
        "Campos asignados desconocidos: {fields}",
        "Champs associés inconnus : {fields}",
    ),
    "Mapping must include '{field}'": (
        "La asignación de columnas debe incluir '{field}'",
        "L’association des colonnes doit inclure '{field}'",
    ),
    "Mapping must include 'amount' (or set debit/credit columns)": (
        "La asignación de columnas debe incluir 'amount' (o indica las columnas de cargo y abono)",
        "L’association des colonnes doit inclure 'amount' (ou indiquez les colonnes débit et crédit)",
    ),
    "Map either 'amount' or debit/credit columns, not both": (
        "Asigna 'amount' o las columnas de cargo y abono, no ambas",
        "Associez soit 'amount', soit les colonnes débit et crédit, pas les deux",
    ),
    "mapping must be valid JSON: {reason}": (
        "La asignación de columnas no es un JSON válido: {reason}",
        "L’association des colonnes n’est pas un JSON valide : {reason}",
    ),
    "mapping must be a JSON object": (
        "La asignación de columnas debe ser un objeto JSON",
        "L’association des colonnes doit être un objet JSON",
    ),
    "debit_column and credit_column must be provided together": (
        "Las columnas de cargo y abono deben indicarse juntas",
        "Les colonnes débit et crédit doivent être indiquées ensemble",
    ),
    "Debit/credit configurations cannot be saved as a profile": (
        "Una configuración con cargo y abono no se puede guardar como perfil",
        "Une configuration débit/crédit ne peut pas être enregistrée comme profil",
    ),
    "File contains no rows": ("El archivo no tiene filas", "Le fichier ne contient aucune ligne"),
    "header_row is out of range": (
        "La fila de cabecera está fuera de rango",
        "La ligne d’en-tête est hors limites",
    ),
    "row {row}: {error}": ("fila {row}: {error}", "ligne {row} : {error}"),
    "missing booking_date/amount": ("falta la fecha o el importe", "date ou montant manquant"),
    "missing booking_date": ("falta la fecha", "date manquante"),
    "missing debit/credit amount": (
        "falta el importe de cargo o abono",
        "montant au débit ou au crédit manquant",
    ),
    "missing amount": ("falta el importe", "montant manquant"),
    "Profile not found": ("Perfil no encontrado", "Profil introuvable"),
    "Statement file exceeds 20 MB": (
        "El extracto supera los 20 MB",
        "Le relevé dépasse 20 Mo",
    ),
    "Transaction not found": ("Movimiento no encontrado", "Opération introuvable"),
    "Category not found": ("Categoría no encontrada", "Catégorie introuvable"),
    "Rule not found": ("Regla no encontrada", "Règle introuvable"),
    "Pattern must be at least 3 characters": (
        "El patrón debe tener al menos 3 caracteres",
        "Le motif doit contenir au moins 3 caractères",
    ),
    "Connection test failed": (
        "La prueba de conexión ha fallado",
        "Le test de connexion a échoué",
    ),
    # Reconciliation
    "Transaction is already matched; unmatch first": (
        "El movimiento ya está conciliado; deshaz la conciliación primero",
        "L’opération est déjà rapprochée ; annulez d’abord le rapprochement",
    ),
    "writeoff_kind is required": ("writeoff_kind es obligatorio", "writeoff_kind est obligatoire"),
    "Counterpart transaction not found": (
        "No se ha encontrado el movimiento de contrapartida",
        "Opération de contrepartie introuvable",
    ),
    "Counterpart transaction is not open for matching": (
        "El movimiento de contrapartida no está disponible para conciliar",
        "L’opération de contrepartie n’est pas disponible pour le rapprochement",
    ),
    "targets (at least 2) are required for a group match": (
        "Una conciliación en grupo necesita al menos 2 documentos (targets)",
        "Un rapprochement groupé nécessite au moins 2 documents (targets)",
    ),
    "group total does not match the transaction amount": (
        "El total del grupo no coincide con el importe del movimiento",
        "Le total du groupe ne correspond pas au montant de l’opération",
    ),
    "amount_applied exceeds the document's open amount": (
        "amount_applied supera el importe pendiente del documento",
        "amount_applied dépasse le montant restant dû du document",
    ),
    "target_id is required": ("target_id es obligatorio", "target_id est obligatoire"),
    "description_regex too long (max 200 chars)": (
        "description_regex demasiado largo (máximo 200 caracteres)",
        "description_regex trop long (200 caractères maximum)",
    ),
    "Invalid description_regex: {reason}": (
        "description_regex no válido: {reason}",
        "description_regex non valide : {reason}",
    ),
    # Catalog and services
    "Tax not found": ("Impuesto no encontrado", "Taxe introuvable"),
    "Series not found": ("Serie no encontrada", "Série introuvable"),
    "Specify either a series ID or a prefix": (
        "Indica el identificador de la serie o su prefijo, solo uno de los dos.",
        "Indiquez soit l’identifiant de la série, soit son préfixe.",
    ),
    "Several series match this prefix. Specify the series ID.": (
        "Varias series tienen este prefijo. Indica el identificador de la serie.",
        "Plusieurs séries ont ce préfixe. Indiquez l’identifiant de la série.",
    ),
    "The number series does not match the document type": (
        "La serie no corresponde a este tipo de documento.",
        "La série ne correspond pas à ce type de document.",
    ),
    "Invalid series prefix or format": (
        "El prefijo o el formato de la serie no es válido.",
        "Le préfixe ou le format de la série est incorrect.",
    ),
    "Annual reset requires %YYYY% or %YY% in the format": (
        "Para reiniciar la numeración cada año, añade %YYYY% o %YY% al formato.",
        "Pour remettre le compteur à zéro chaque année, ajoutez %YYYY% ou %YY% au format.",
    ),
    "The format must contain one number placeholder such as %NNNN%": (
        "El formato debe incluir un único marcador de número, por ejemplo %NNNN%.",
        "Le format doit contenir un seul marqueur de numéro, par exemple %NNNN%.",
    ),
    "The document number cannot exceed 40 characters": (
        "El número de documento no puede superar los 40 caracteres.",
        "Le numéro du document ne peut pas dépasser 40 caractères.",
    ),
    "This prefix already exists for this document type": (
        "Ya existe una serie con este prefijo para este tipo de documento.",
        "Une série avec ce préfixe existe déjà pour ce type de document.",
    ),
    "Another series already uses this numbering pattern": (
        "Otra serie ya utiliza esta combinación de prefijo y formato.",
        "Une autre série utilise déjà cette combinaison de préfixe et de format.",
    ),
    "The existing series {prefix} is incompatible with the preset": (
        "La serie existente {prefix} es incompatible con la configuración propuesta.",
        "La série existante {prefix} est incompatible avec la configuration proposée.",
    ),
    "Choose another default series first": (
        "Elige antes otra serie predeterminada.",
        "Choisissez d’abord une autre série par défaut.",
    ),
    "Numbering cannot be changed for a series already in use": (
        "No se puede cambiar la numeración de una serie en uso.",
        "La numérotation d’une série en cours d’utilisation ne peut plus être modifiée.",
    ),
    "Payment method not found": ("Forma de pago no encontrada", "Mode de paiement introuvable"),
    "A payment method named '{name}' already exists": (
        "Ya existe una forma de pago llamada '{name}'",
        "Un mode de paiement nommé '{name}' existe déjà",
    ),
    "A service with code '{code}' already exists": (
        "Ya existe un servicio con el código '{code}'",
        "Un service avec le code '{code}' existe déjà",
    ),
    "Contact not found": ("Contacto no encontrado", "Contact introuvable"),
    "Service not found": ("Servicio no encontrado", "Service introuvable"),
    # Expenses
    "Too many files (max 50 per upload)": (
        "Demasiados archivos (máximo 50 por subida)",
        "Trop de fichiers (50 maximum par envoi)",
    ),
    "{filename} exceeds 20 MB": ("{filename} supera los 20 MB", "{filename} dépasse 20 Mo"),
    "{filename}: only PDF, JPEG, PNG or WebP files are accepted": (
        "{filename}: solo se admiten archivos PDF, JPEG, PNG o WebP",
        "{filename} : seuls les fichiers PDF, JPEG, PNG ou WebP sont acceptés",
    ),
    "Image is too large": ("La imagen es demasiado grande", "L’image est trop volumineuse"),
    "Image could not be read": ("No se ha podido leer la imagen", "Impossible de lire l’image"),
    "Expense document not found": (
        "Documento de gasto no encontrado",
        "Document de dépense introuvable",
    ),
    "Undo the bank reconciliation of this expense before deleting it": (
        "Deshaz la conciliación bancaria de este gasto antes de borrarlo",
        "Annulez le rapprochement bancaire de cette dépense avant de la supprimer",
    ),
    "Cannot re-extract an approved document": (
        "No se puede volver a extraer un documento aprobado",
        "Impossible de relancer l’extraction d’un document approuvé",
    ),
    "Cannot reject an approved document": (
        "No se puede rechazar un documento aprobado",
        "Impossible de refuser un document approuvé",
    ),
    "Cannot delete an approved document": (
        "No se puede borrar un documento aprobado",
        "Impossible de supprimer un document approuvé",
    ),
    "Document is linked to expense {expense}": (
        "El documento está vinculado al gasto {expense}",
        "Le document est lié à la dépense {expense}",
    ),
    "Document is {status}, not reviewable": (
        "El documento está en estado {status} y no se puede revisar",
        "Le document est à l’état {status} et ne peut pas être vérifié",
    ),
    "Document already approved as expense {expense}": (
        "El documento ya se aprobó como gasto {expense}",
        "Le document a déjà été approuvé comme dépense {expense}",
    ),
    "Purchase total cannot be 0": (
        "El total de la compra no puede ser 0",
        "Le total de l’achat ne peut pas être 0",
    ),
    "Expense not found": ("Gasto no encontrado", "Dépense introuvable"),
    "Expense {number} already imported": (
        "El gasto {number} ya está importado",
        "La dépense {number} est déjà importée",
    ),
    "Duplicate: same supplier, number and total as expense {expense}": (
        "Duplicado: mismo proveedor, número y total que el gasto {expense}",
        "Doublon : même fournisseur, même numéro et même total que la dépense {expense}",
    ),
    "Provide contact_id, new_supplier_name or merchant": (
        "Indica contact_id, new_supplier_name o merchant",
        "Indiquez contact_id, new_supplier_name ou merchant",
    ),
    "Supplier not found": ("Proveedor no encontrado", "Fournisseur introuvable"),
    # Invoices, quotes and recurring
    "Invoice not found": ("Factura no encontrada", "Facture introuvable"),
    "Invoice {number} already imported": (
        "La factura {number} ya está importada",
        "La facture {number} est déjà importée",
    ),
    "Only draft or freshly issued invoices can be voided": (
        "Solo se pueden anular borradores o facturas recién emitidas",
        "Seuls les brouillons ou les factures tout juste émises peuvent être annulés",
    ),
    "Number series not found": (
        "Serie de numeración no encontrada",
        "Série de numérotation introuvable",
    ),
    "Only draft documents can be issued": (
        "Solo se pueden emitir documentos en borrador",
        "Seuls les documents en brouillon peuvent être émis",
    ),
    "Cannot issue a document without lines": (
        "No se puede emitir un documento sin líneas",
        "Impossible d’émettre un document sans lignes",
    ),
    "A number series is required to issue": (
        "Para emitir hace falta una serie de numeración",
        "Une série de numérotation est nécessaire pour émettre",
    ),
    "Issued documents are immutable; create a credit note instead": (
        "Los documentos emitidos no se pueden modificar; crea una rectificativa",
        "Les documents émis ne sont pas modifiables ; créez un avoir",
    ),
    "Draft documents cannot be shared — issue them first": (
        "Los borradores no se pueden compartir: emítelos primero",
        "Les brouillons ne peuvent pas être partagés : émettez-les d’abord",
    ),
    "Document not found": ("Documento no encontrado", "Document introuvable"),
    "Invalid PDF template": ("La plantilla PDF no es válida", "Le modèle PDF n’est pas valide"),
    "PDF engine unavailable: WeasyPrint system libraries not installed": (
        "Motor de PDF no disponible: faltan las librerías de sistema de WeasyPrint",
        "Moteur PDF indisponible : les bibliothèques système de WeasyPrint ne sont pas installées",
    ),
    "Quote not found": ("Presupuesto no encontrado", "Devis introuvable"),
    "series_id must be a quote series": (
        "La serie debe ser de presupuestos",
        "La série doit être une série de devis",
    ),
    "series_id must be an invoice series": (
        "La serie debe ser de facturas",
        "La série doit être une série de factures",
    ),
    "Only issued or sent quotes can be accepted": (
        "Solo se pueden aceptar presupuestos emitidos o enviados",
        "Seuls les devis émis ou envoyés peuvent être acceptés",
    ),
    "Only issued or sent quotes can be rejected": (
        "Solo se pueden rechazar presupuestos emitidos o enviados",
        "Seuls les devis émis ou envoyés peuvent être refusés",
    ),
    "Quote has already been converted into an invoice": (
        "El presupuesto ya se ha convertido en factura",
        "Le devis a déjà été converti en facture",
    ),
    "Only issued, sent or accepted quotes can be converted": (
        "Solo se pueden convertir presupuestos emitidos, enviados o aceptados",
        "Seuls les devis émis, envoyés ou acceptés peuvent être convertis",
    ),
    "Recurring invoice not found": (
        "Factura recurrente no encontrada",
        "Facture récurrente introuvable",
    ),
    "A recurring invoice needs at least one template line": (
        "Una factura recurrente necesita al menos una línea",
        "Une facture récurrente nécessite au moins une ligne",
    ),
    # Payroll
    "Employee not found": ("Empleado no encontrado", "Employé introuvable"),
    "Payroll run not found": ("Nómina no encontrada", "Paie introuvable"),
    "Payroll run for {month}/{year} already exists": (
        "La nómina de {month}/{year} ya existe",
        "La paie de {month}/{year} existe déjà",
    ),
    "Payslip not found in this run": (
        "Recibo de nómina no encontrado en esta nómina",
        "Bulletin de paie introuvable dans cette paie",
    ),
    "Payslips can only be edited while the run is a draft": (
        "Los recibos solo se pueden editar mientras la nómina esté en borrador",
        "Les bulletins ne sont modifiables que tant que la paie est en brouillon",
    ),
    "Deductions cannot exceed the gross salary": (
        "Las deducciones no pueden superar el salario bruto",
        "Les retenues ne peuvent pas dépasser le salaire brut",
    ),
    "Only draft payroll runs can be confirmed": (
        "Solo se pueden confirmar nóminas en borrador",
        "Seules les paies en brouillon peuvent être confirmées",
    ),
    "Cannot confirm a payroll run without payslips": (
        "No se puede confirmar una nómina sin recibos",
        "Impossible de confirmer une paie sans bulletins",
    ),
    "Only confirmed (unpaid) payroll runs can be unconfirmed": (
        "Solo se puede desconfirmar una nómina confirmada y sin pagar",
        "Seules les paies confirmées et non payées peuvent revenir en brouillon",
    ),
    "Only confirmed payroll runs can be marked as paid": (
        "Solo se pueden marcar como pagadas las nóminas confirmadas",
        "Seules les paies confirmées peuvent être marquées comme payées",
    ),
    "Payslip not found": ("Recibo de nómina no encontrado", "Bulletin de paie introuvable"),
    "Uploaded file is empty": ("El archivo subido está vacío", "Le fichier envoyé est vide"),
    "File exceeds 20 MB": ("El archivo supera los 20 MB", "Le fichier dépasse 20 Mo"),
    "Payslip must be a PDF, PNG or JPEG": (
        "El recibo de nómina debe ser un PDF, PNG o JPEG",
        "Le bulletin de paie doit être un PDF, PNG ou JPEG",
    ),
    "Payslip has no attached document": (
        "El recibo de nómina no tiene documento adjunto",
        "Aucun document n’est joint au bulletin de paie",
    ),
    "Payslip run or employee not found": (
        "Nómina o empleado no encontrado",
        "Paie ou employé introuvable",
    ),
    # Projects
    "Milestone not found": ("Hito no encontrado", "Jalon introuvable"),
    "Project not found": ("Proyecto no encontrado", "Projet introuvable"),
    "Member not found": ("Miembro no encontrado", "Membre introuvable"),
    "Task not found": ("Tarea no encontrada", "Tâche introuvable"),
    "Stage not found": ("Columna no encontrada", "Colonne introuvable"),
    "Time entry not found": ("Imputación no encontrada", "Saisie de temps introuvable"),
    # Settings
    "Unknown settings key '{key}'": (
        "Ajuste desconocido: '{key}'",
        "Paramètre inconnu : '{key}'",
    ),
    "password is required on creation": (
        "La contraseña es obligatoria al crear la cuenta",
        "Le mot de passe est obligatoire à la création",
    ),
    "secret is required on creation": (
        "La clave es obligatoria al crear la cuenta",
        "Le secret est obligatoire à la création",
    ),
    "Only one SMTP account is allowed; edit the existing one": (
        "Solo puede haber una cuenta SMTP; edita la existente",
        "Un seul compte SMTP est autorisé ; modifiez le compte existant",
    ),
    "Only one IMAP account is allowed; edit the existing one": (
        "Solo puede haber una cuenta IMAP; edita la existente",
        "Un seul compte IMAP est autorisé ; modifiez le compte existant",
    ),
    "SMTP account not found": ("Cuenta SMTP no encontrada", "Compte SMTP introuvable"),
    "IMAP account not found": ("Cuenta IMAP no encontrada", "Compte IMAP introuvable"),
    "Template not found": ("Plantilla no encontrada", "Modèle introuvable"),
    "Empty file": ("Archivo vacío", "Fichier vide"),
    "Logo too large (max 5 MB)": (
        "El logo es demasiado grande (máximo 5 MB)",
        "Logo trop volumineux (5 Mo maximum)",
    ),
    "Logo must be a PNG, JPEG, WebP or GIF image": (
        "El logo debe ser una imagen PNG, JPEG, WebP o GIF",
        "Le logo doit être une image PNG, JPEG, WebP ou GIF",
    ),
    "default_expiry_days must be between 1 and 365": (
        "default_expiry_days debe estar entre 1 y 365",
        "default_expiry_days doit être compris entre 1 et 365",
    ),
    "day_of_month must be 1-28": (
        "day_of_month debe estar entre 1 y 28",
        "day_of_month doit être compris entre 1 et 28",
    ),
    "send_hour must be 0-23": (
        "send_hour debe estar entre 0 y 23",
        "send_hour doit être compris entre 0 et 23",
    ),
    "invalid email: {reason}": ("Email no válido: {reason}", "Adresse e-mail non valide : {reason}"),
    "file_format must be 'csv' or 'xlsx'": (
        "file_format debe ser 'csv' o 'xlsx'",
        "file_format doit être 'csv' ou 'xlsx'",
    ),
    "annual_hours must be between 1 and 4000": (
        "annual_hours debe estar entre 1 y 4000",
        "annual_hours doit être compris entre 1 et 4000",
    ),
}

CATALOGUE: dict[str, dict[str, str]] = {
    **{source: {"en": en, "es": source, "fr": fr} for source, (en, fr) in _FROM_SPANISH.items()},
    **{source: {"en": source, "es": es, "fr": fr} for source, (es, fr) in _FROM_ENGLISH.items()},
}


def _validation(es: str, fr: str) -> dict[str, str]:
    return {"es": es, "fr": fr}


# Pydantic errors, by error type; `.one` is the singular of a length limit.
# English is what Pydantic already writes, so it has no entry.
VALIDATION: dict[str, dict[str, str]] = {
    "value_error": _validation("Valor no válido: {error}", "Valeur non valide : {error}"),
    "email": _validation("Email no válido: {reason}", "Adresse e-mail non valide : {reason}"),
    "missing": _validation("Campo obligatorio", "Champ obligatoire"),
    "extra_forbidden": _validation("Campo no permitido", "Champ non autorisé"),
    "json_invalid": _validation("JSON no válido", "JSON non valide"),
    "string_type": _validation("Debe ser un texto", "Doit être un texte"),
    "string_too_short": _validation(
        "Debe tener al menos {min_length} caracteres",
        "Doit contenir au moins {min_length} caractères",
    ),
    "string_too_short.one": _validation(
        "Debe tener al menos {min_length} carácter", "Doit contenir au moins {min_length} caractère"
    ),
    "string_too_long": _validation(
        "No puede tener más de {max_length} caracteres",
        "Ne doit pas dépasser {max_length} caractères",
    ),
    "string_too_long.one": _validation(
        "No puede tener más de {max_length} carácter", "Ne doit pas dépasser {max_length} caractère"
    ),
    "string_pattern_mismatch": _validation("El formato no es válido", "Le format n’est pas valide"),
    "too_short": _validation(
        "Debe tener al menos {min_length} elementos", "Doit contenir au moins {min_length} éléments"
    ),
    "too_short.one": _validation(
        "Debe tener al menos {min_length} elemento", "Doit contenir au moins {min_length} élément"
    ),
    "too_long": _validation(
        "No puede tener más de {max_length} elementos", "Ne doit pas dépasser {max_length} éléments"
    ),
    "too_long.one": _validation(
        "No puede tener más de {max_length} elemento", "Ne doit pas dépasser {max_length} élément"
    ),
    "greater_than": _validation("Debe ser mayor que {gt}", "Doit être supérieur à {gt}"),
    "greater_than_equal": _validation(
        "Debe ser mayor o igual que {ge}", "Doit être supérieur ou égal à {ge}"
    ),
    "less_than": _validation("Debe ser menor que {lt}", "Doit être inférieur à {lt}"),
    "less_than_equal": _validation(
        "Debe ser menor o igual que {le}", "Doit être inférieur ou égal à {le}"
    ),
    "multiple_of": _validation(
        "Debe ser múltiplo de {multiple_of}", "Doit être un multiple de {multiple_of}"
    ),
    "int_type": _validation("Debe ser un número entero", "Doit être un nombre entier"),
    "int_parsing": _validation("Debe ser un número entero", "Doit être un nombre entier"),
    "int_from_float": _validation("Debe ser un número entero", "Doit être un nombre entier"),
    "float_type": _validation("Debe ser un número", "Doit être un nombre"),
    "float_parsing": _validation("Debe ser un número", "Doit être un nombre"),
    "finite_number": _validation("Debe ser un número finito", "Doit être un nombre fini"),
    "decimal_type": _validation("Debe ser un número", "Doit être un nombre"),
    "decimal_parsing": _validation("Debe ser un número", "Doit être un nombre"),
    "decimal_max_digits": _validation("Demasiadas cifras", "Trop de chiffres"),
    "decimal_max_places": _validation("Demasiados decimales", "Trop de décimales"),
    "decimal_whole_digits": _validation(
        "Demasiadas cifras antes de la coma", "Trop de chiffres avant la virgule"
    ),
    "bool_type": _validation("Debe ser verdadero o falso", "Doit être vrai ou faux"),
    "bool_parsing": _validation("Debe ser verdadero o falso", "Doit être vrai ou faux"),
    "date_type": _validation("Fecha no válida", "Date non valide"),
    "date_parsing": _validation("Fecha no válida", "Date non valide"),
    "date_from_datetime_parsing": _validation("Fecha no válida", "Date non valide"),
    "date_from_datetime_inexact": _validation("Fecha no válida", "Date non valide"),
    "datetime_type": _validation("Fecha y hora no válidas", "Date et heure non valides"),
    "datetime_parsing": _validation("Fecha y hora no válidas", "Date et heure non valides"),
    "datetime_from_date_parsing": _validation("Fecha y hora no válidas", "Date et heure non valides"),
    "uuid_type": _validation("Identificador no válido", "Identifiant non valide"),
    "uuid_parsing": _validation("Identificador no válido", "Identifiant non valide"),
    "enum": _validation("Debe ser uno de: {expected}", "Doit être l’une des valeurs : {expected}"),
    "literal_error": _validation("Debe ser uno de: {expected}", "Doit être l’une des valeurs : {expected}"),
    "list_type": _validation("Debe ser una lista", "Doit être une liste"),
    "dict_type": _validation("Debe ser un objeto", "Doit être un objet"),
    "model_type": _validation("Debe ser un objeto", "Doit être un objet"),
    "model_attributes_type": _validation("Debe ser un objeto", "Doit être un objet"),
}
