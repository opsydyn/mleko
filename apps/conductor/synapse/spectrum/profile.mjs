// Saved estimates must also pass today's allow list and separation margin.
// The sentinel 100 denotes an explicit listener or score choice. Inferred
// labels can never earn it. No alternative labels or features are stored.
const axes=['genre','section'];
export function extend(tests){
  const schema={
    name:'mleko.synapse.spectrum',
    fields:[...tests.schema.fields,'genreGap','sectionGap'],
    check(row){
      return tests.schema.check(row)&&axes.every(key=>{
        const gap=row[key+'Gap'],score=row[key+'Score'];
        return Number.isInteger(gap)&&(score===100?gap===100:gap>0&&gap<=score);
      });
    }
  };
  function active(row,policy){
    const rules=policy?.spectrum;
    return !!rules&&schema.check(row)&&tests.active(row,policy)&&axes.every(key=>
      row[key+'Score']===100||
      rules[key+'s'].includes(row[key])&&row[key+'Gap']>=rules.margin);
  }
  return {schema,active};
}
