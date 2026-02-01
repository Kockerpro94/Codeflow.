import React from 'react';

function Dashboard() {
  return (
    <div>
      <h1 className="text-3xl font-bold mb-6">Dashboard</h1>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="card"><h3 className="text-lg font-semibold mb-2">Total Tasks</h3><p className="text-3xl font-bold text-primary-600">24</p></div>
        <div className="card"><h3 className="text-lg font-semibold mb-2">Completed</h3><p className="text-3xl font-bold text-green-600">18</p></div>
        <div className="card"><h3 className="text-lg font-semibold mb-2">In Progress</h3><p className="text-3xl font-bold text-yellow-600">4</p></div>
        <div className="card"><h3 className="text-lg font-semibold mb-2">Overdue</h3><p className="text-3xl font-bold text-red-600">2</p></div>
      </div>
    </div>
  );
}

export default Dashboard;
