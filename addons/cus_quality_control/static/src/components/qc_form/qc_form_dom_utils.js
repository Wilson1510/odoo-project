/** @odoo-module **/

export function loadTailwindCDN() {
    if (document.querySelector('script[src*="tailwindcss"]')) {
        return;
    }
    const tailwindScript = document.createElement("script");
    tailwindScript.src = "https://cdn.tailwindcss.com";
    document.head.appendChild(tailwindScript);
}

export function loadFontAwesome() {
    if (document.querySelector('link[href*="font-awesome"]')) {
        return;
    }
    const fontAwesomeLink = document.createElement("link");
    fontAwesomeLink.rel = "stylesheet";
    fontAwesomeLink.href =
        "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0/css/all.min.css";
    document.head.appendChild(fontAwesomeLink);
}

export function scrollToAcceptanceSection(productId, delayMs = 150) {
    setTimeout(() => {
        const element = document.getElementById(`acceptance-section-${productId}`);
        if (element) {
            element.scrollIntoView({
                behavior: "smooth",
                block: "center",
            });
        }
    }, delayMs);
}
