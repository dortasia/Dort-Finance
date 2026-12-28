const views = {
    Users: { columns: ['User ID', 'Company ID', 'Verified', 'Onboarded', 'Updated'], description: 'Account status. Make account changes through the application.' },
    Onboarding: { columns: ['User ID', 'Company ID', 'Employee count', 'Social links'], description: 'Saved setup progress. Change these fields through onboarding.' },
    Uploads: { columns: ['File ID', 'Media type', 'Created'], description: 'Metadata for files stored by the local API.' },
    Payroll: { columns: ['Run ID', 'Period', 'Status'], description: 'Synthetic payroll rows served by the payroll API.' },
    Requests: { columns: ['Time', 'Method', 'Route', 'Status', 'Duration (ms)', 'Request ID'], description: 'The last 100 completed API requests in this process. Match an ID with the backend terminal logs.' },
};

const find = (id) => document.getElementById(id);
const view = find('view');
const filter = find('filter');
const status = find('status');
let snapshot;

function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
}

function renderTable() {
    const selected = views[view.value];
    const heading = element('tr', '');
    heading.append(...selected.columns.map((column) => element('th', column)));
    find('columns').replaceChildren(heading);
    find('description').textContent = selected.description;

    const query = filter.value.trim().toLowerCase();
    const rows = (snapshot?.tables[view.value] ?? []).filter((row) =>
        row.some((value) => String(value ?? '').toLowerCase().includes(query)));
    find('rows').replaceChildren(...rows.map((values) => {
        const row = element('tr', '');
        row.append(...values.map((value) => element('td', value ?? '—')));
        return row;
    }));
    if (!rows.length) {
        const row = find('rows').insertRow();
        const cell = row.insertCell();
        cell.colSpan = selected.columns.length;
        cell.textContent = 'No rows to display.';
    }
}

async function refresh() {
    try {
        const response = await fetch('/_local/snapshot');
        if (!response.ok) throw new Error('Snapshot unavailable');
        snapshot = await response.json();
        find('counts').replaceChildren(...Object.entries(snapshot.counts).map(([label, count]) => {
            const card = element('div', '');
            card.append(element('dt', label), element('dd', count));
            return card;
        }));
        status.textContent = `API ${snapshot.ready ? 'ready' : 'unavailable'} · Updated ${new Date().toLocaleTimeString()}`;
        renderTable();
    } catch {
        status.textContent = 'Could not load the dashboard. Check that the local API is running, then refresh.';
    }
}

view.addEventListener('change', () => {
    filter.value = '';
    renderTable();
});
filter.addEventListener('input', renderTable);
find('refresh').addEventListener('click', refresh);
refresh();
